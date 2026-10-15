import { readFile, stat, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { config } from "dotenv";
import {
  createPublicClient,
  createWalletClient,
  encodeAbiParameters,
  http,
  isHex,
  keccak256,
  parseUnits,
  toBytes,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const packageDirectory = resolve(scriptDirectory, "..");
const repositoryRoot = resolve(packageDirectory, "../..");
const deploymentPath = resolve(packageDirectory, "deployments/base-sepolia.json");
const outputPath = resolve(packageDirectory, "deployments/base-sepolia-agents.json");
const privateWalletPath = resolve(packageDirectory, "deployments/base-sepolia-agent-wallets.private.json");
const catalogPath = resolve(repositoryRoot, "marketplace/agents.json");

config({ path: resolve(repositoryRoot, ".env"), quiet: true });
config({ path: resolve(repositoryRoot, ".env.local"), override: true, quiet: true });

if (process.env.SETTLEMENT_MODE !== "testnet") throw new Error("Set SETTLEMENT_MODE=testnet before seeding the marketplace");
const privateKey = process.env.BASE_SEPOLIA_PRIVATE_KEY;
if (!privateKey || !isHex(privateKey) || privateKey.length !== 66) throw new Error("BASE_SEPOLIA_PRIVATE_KEY must be a testnet-only 32-byte key");
const profileBaseUrl = process.env.AGENT_PROFILE_BASE_URL?.replace(/\/$/, "");
if (!profileBaseUrl || !/^https?:\/\//.test(profileBaseUrl)) throw new Error("AGENT_PROFILE_BASE_URL must point to the public PandaMesh API");
if (await exists(outputPath) && process.env.ALLOW_REGISTRY_RESEED !== "true") throw new Error(`Marketplace seed already exists at ${outputPath}`);

const deployment = JSON.parse(await readFile(deploymentPath, "utf8"));
const catalog = JSON.parse(await readFile(catalogPath, "utf8"));
const artifact = JSON.parse(await readFile(resolve(packageDirectory, "artifacts/contracts/AgentRegistry.sol/AgentRegistry.json"), "utf8"));
const deployer = privateKeyToAccount(privateKey);
const rpcUrl = process.env.BASE_SEPOLIA_RPC_URL ?? "https://sepolia.base.org";
const publicClient = createPublicClient({ chain: baseSepolia, transport: http(rpcUrl) });
const walletClient = createWalletClient({ account: deployer, chain: baseSepolia, transport: http(rpcUrl) });
if (await publicClient.getChainId() !== baseSepolia.id) throw new Error("Registry seeding RPC is not Base Sepolia");

let walletVault;
if (await exists(privateWalletPath)) {
  walletVault = JSON.parse(await readFile(privateWalletPath, "utf8"));
} else {
  walletVault = {
    warning: "TESTNET-ONLY PRIVATE KEYS. Never fund or reuse these wallets on mainnet.",
    agents: Object.fromEntries(catalog.map((entry) => [entry.profile.slug, generatePrivateKey()])),
  };
  await writeFile(privateWalletPath, `${JSON.stringify(walletVault, null, 2)}\n`, { flag: "wx", mode: 0o600 });
}

const registrations = [];
for (const entry of catalog) {
  const profileJson = JSON.stringify(entry.profile);
  const profileUri = `${profileBaseUrl}/registry/profiles/${entry.profile.slug}`;
  const profileHash = keccak256(toBytes(profileJson));
  const capabilityNames = entry.capabilities.map((item) => item.name);
  const prices = entry.capabilities.map((item) => parseUnits(String(item.price), 6));
  const agent = privateKeyToAccount(walletVault.agents[entry.profile.slug]);
  const nonce = await publicClient.readContract({ address: deployment.agentRegistry, abi: artifact.abi, functionName: "registrationNonces", args: [agent.address] });
  const deadline = BigInt(Math.floor(Date.now() / 1000) + 3_600);
  const capabilitiesHash = keccak256(encodeAbiParameters([{ type: "string[]" }, { type: "uint256[]" }], [capabilityNames, prices]));
  const signature = await agent.signTypedData({
    domain: { name: "PandaMesh Agent Registry", version: "1", chainId: baseSepolia.id, verifyingContract: deployment.agentRegistry },
    types: { RegisterAgent: [
      { name: "agentOwner", type: "address" },
      { name: "profileURIHash", type: "bytes32" },
      { name: "profileHash", type: "bytes32" },
      { name: "capabilitiesHash", type: "bytes32" },
      { name: "nonce", type: "uint256" },
      { name: "deadline", type: "uint256" },
    ] },
    primaryType: "RegisterAgent",
    message: { agentOwner: agent.address, profileURIHash: keccak256(toBytes(profileUri)), profileHash, capabilitiesHash, nonce, deadline },
  });
  const hash = await walletClient.writeContract({
    account: deployer,
    address: deployment.agentRegistry,
    abi: artifact.abi,
    functionName: "registerAgentFor",
    args: [agent.address, profileUri, profileHash, capabilityNames, prices, deadline, signature],
  });
  const receipt = await publicClient.waitForTransactionReceipt({ hash, confirmations: 2 });
  if (receipt.status !== "success") throw new Error(`Registration failed for ${entry.profile.slug}: ${hash}`);
  const nextAgentId = await publicClient.readContract({ address: deployment.agentRegistry, abi: artifact.abi, functionName: "nextAgentId" });
  registrations.push({ slug: entry.profile.slug, agentId: String(nextAgentId - 1n), ownerAndPayoutWallet: agent.address, profileUri, profileHash, transactionHash: hash, blockNumber: Number(receipt.blockNumber) });
}

await writeFile(outputPath, `${JSON.stringify({ registry: deployment.agentRegistry, chainId: baseSepolia.id, registrations, seededAt: new Date().toISOString() }, null, 2)}\n`, { flag: "w" });
console.log(JSON.stringify({ registry: deployment.agentRegistry, registrations }, null, 2));
console.log(`Private testnet agent wallets were stored locally at ${privateWalletPath} and were not printed.`);

async function exists(path) {
  try { await stat(path); return true; } catch (error) { if (error?.code === "ENOENT") return false; throw error; }
}
