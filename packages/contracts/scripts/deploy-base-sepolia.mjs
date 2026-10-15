import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  createPublicClient,
  createWalletClient,
  formatEther,
  http,
  isHex,
  parseUnits,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";
import { config } from "dotenv";

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const packageDirectory = resolve(scriptDirectory, "..");
const repositoryRoot = resolve(packageDirectory, "../..");
const outputPath = resolve(packageDirectory, "deployments/base-sepolia.json");
const localEnvironmentPath = resolve(repositoryRoot, ".env.local");

config({ path: resolve(repositoryRoot, ".env"), quiet: true });
config({ path: resolve(repositoryRoot, ".env.local"), override: true, quiet: true });

const rpcUrl = process.env.BASE_SEPOLIA_RPC_URL ?? "https://sepolia.base.org";
const privateKey = process.env.BASE_SEPOLIA_PRIVATE_KEY;
if (!privateKey || !isHex(privateKey) || privateKey.length !== 66) {
  throw new Error("BASE_SEPOLIA_PRIVATE_KEY must be a 32-byte 0x-prefixed testnet key");
}
if (process.env.SETTLEMENT_MODE !== "testnet") {
  throw new Error("Set SETTLEMENT_MODE=testnet explicitly before deploying contracts");
}
try {
  await stat(outputPath);
  if (process.env.ALLOW_REDEPLOY !== "true") {
    throw new Error(`Deployment already exists at ${outputPath}; set ALLOW_REDEPLOY=true to replace it`);
  }
} catch (error) {
  if (error?.code !== "ENOENT") throw error;
}

const account = privateKeyToAccount(privateKey);
const publicClient = createPublicClient({ chain: baseSepolia, transport: http(rpcUrl) });
const walletClient = createWalletClient({ account, chain: baseSepolia, transport: http(rpcUrl) });
const chainId = await publicClient.getChainId();
if (chainId !== baseSepolia.id) {
  throw new Error(`RPC chain mismatch: expected ${baseSepolia.id}, received ${chainId}`);
}
const balance = await publicClient.getBalance({ address: account.address });
if (balance === 0n) {
  throw new Error(`Deployer ${account.address} has no Base Sepolia ETH for gas`);
}

const mockArtifact = await artifact("MockUSDC.sol", "MockUSDC");
const registryArtifact = await artifact("AgentRegistry.sol", "AgentRegistry");
const escrowArtifact = await artifact("AgentEscrow.sol", "AgentEscrow");
const supply = parseUnits(process.env.MOCK_USDC_INITIAL_SUPPLY ?? "1000000", 6);

console.log(`Deploying from ${account.address} with ${formatEther(balance)} Base Sepolia ETH`);
const registryHash = await walletClient.deployContract({
  account,
  abi: registryArtifact.abi,
  bytecode: registryArtifact.bytecode,
  args: [account.address],
});
const registryReceipt = await publicClient.waitForTransactionReceipt({ hash: registryHash, confirmations: 2 });
if (!registryReceipt.contractAddress || registryReceipt.status !== "success") {
  throw new Error(`AgentRegistry deployment failed: ${registryHash}`);
}

const mockHash = await walletClient.deployContract({
  account,
  abi: mockArtifact.abi,
  bytecode: mockArtifact.bytecode,
  args: [account.address, supply],
});
const mockReceipt = await publicClient.waitForTransactionReceipt({ hash: mockHash, confirmations: 2 });
if (!mockReceipt.contractAddress || mockReceipt.status !== "success") {
  throw new Error(`MockUSDC deployment failed: ${mockHash}`);
}

const escrowHash = await walletClient.deployContract({
  account,
  abi: escrowArtifact.abi,
  bytecode: escrowArtifact.bytecode,
  args: [mockReceipt.contractAddress, registryReceipt.contractAddress, account.address, account.address],
});
const escrowReceipt = await publicClient.waitForTransactionReceipt({ hash: escrowHash, confirmations: 2 });
if (!escrowReceipt.contractAddress || escrowReceipt.status !== "success") {
  throw new Error(`AgentEscrow deployment failed: ${escrowHash}`);
}

const recorderHash = await walletClient.writeContract({
  account,
  address: registryReceipt.contractAddress,
  abi: registryArtifact.abi,
  functionName: "setOutcomeRecorder",
  args: [escrowReceipt.contractAddress, true],
});
const recorderReceipt = await publicClient.waitForTransactionReceipt({ hash: recorderHash, confirmations: 2 });
if (recorderReceipt.status !== "success") throw new Error(`Outcome recorder authorization failed: ${recorderHash}`);

const deployment = {
  network: "base-sepolia",
  chainId: baseSepolia.id,
  deployer: account.address,
  resolver: account.address,
  agentRegistry: registryReceipt.contractAddress,
  mockUsdc: mockReceipt.contractAddress,
  agentEscrow: escrowReceipt.contractAddress,
  transactions: {
    agentRegistry: registryHash,
    mockUsdc: mockHash,
    agentEscrow: escrowHash,
    authorizeOutcomeRecorder: recorderHash,
  },
  blocks: {
    agentRegistry: Number(registryReceipt.blockNumber),
    mockUsdc: Number(mockReceipt.blockNumber),
    agentEscrow: Number(escrowReceipt.blockNumber),
    authorizeOutcomeRecorder: Number(recorderReceipt.blockNumber),
  },
  deployedAt: new Date().toISOString(),
};

await mkdir(dirname(outputPath), { recursive: true });
await writeFile(outputPath, `${JSON.stringify(deployment, null, 2)}\n`, { flag: "w" });
await updateLocalEnvironment({
  BASE_SEPOLIA_AGENT_REGISTRY_ADDRESS: deployment.agentRegistry,
  BASE_SEPOLIA_AGENT_REGISTRY_DEPLOYMENT_BLOCK: String(deployment.blocks.agentRegistry),
  BASE_SEPOLIA_MOCK_USDC_ADDRESS: deployment.mockUsdc,
  BASE_SEPOLIA_ESCROW_ADDRESS: deployment.agentEscrow,
});
console.log(JSON.stringify(deployment, null, 2));
console.log("Contract addresses and the Registry deployment block were written to .env.local without changing the private key.");

async function artifact(source, name) {
  const path = resolve(packageDirectory, `artifacts/contracts/${source}/${name}.json`);
  return JSON.parse(await readFile(path, "utf8"));
}

async function updateLocalEnvironment(values) {
  let text = "";
  try {
    text = await readFile(localEnvironmentPath, "utf8");
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }
  for (const [key, value] of Object.entries(values)) {
    const line = `${key}=${value}`;
    const pattern = new RegExp(`^${key}=.*$`, "m");
    text = pattern.test(text) ? text.replace(pattern, line) : `${text}${text.endsWith("\n") || text.length === 0 ? "" : "\n"}${line}\n`;
  }
  await writeFile(localEnvironmentPath, text, { mode: 0o600 });
}
