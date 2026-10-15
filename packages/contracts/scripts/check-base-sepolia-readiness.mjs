import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { config } from "dotenv";
import { createPublicClient, formatEther, http, isHex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const packageDirectory = resolve(scriptDirectory, "..");
const repositoryRoot = resolve(packageDirectory, "../..");
config({ path: resolve(repositoryRoot, ".env"), quiet: true });
config({ path: resolve(repositoryRoot, ".env.local"), override: true, quiet: true });

const privateKey = process.env.BASE_SEPOLIA_PRIVATE_KEY;
if (!privateKey || !isHex(privateKey) || privateKey.length !== 66) {
  throw new Error("A testnet-only BASE_SEPOLIA_PRIVATE_KEY is not configured");
}
const account = privateKeyToAccount(privateKey);
const client = createPublicClient({
  chain: baseSepolia,
  transport: http(process.env.BASE_SEPOLIA_RPC_URL ?? "https://sepolia.base.org"),
});
const chainId = await client.getChainId();
if (chainId !== baseSepolia.id) throw new Error(`Expected Base Sepolia ${baseSepolia.id}, received ${chainId}`);
const balance = await client.getBalance({ address: account.address });
const profileUrl = process.env.AGENT_PROFILE_BASE_URL ?? "";
const profileUrlReady = /^https:\/\/.+/.test(profileUrl);
const deployment = await readDeployment();

console.log(JSON.stringify({
  network: "base-sepolia",
  chainId,
  deployerAddress: account.address,
  gasBalanceEth: formatEther(balance),
  gasFunded: balance > 0n,
  publicProfileUrlConfigured: profileUrlReady,
  contractsDeployed: deployment !== null,
  readyToDeploy: balance > 0n,
  readyToSeedMarketplace: balance > 0n && profileUrlReady && deployment !== null,
  nextAction: balance === 0n
    ? "Fund the public deployer address with Base Sepolia ETH from a faucet."
    : !deployment
      ? "Run the Base Sepolia deployment command."
      : !profileUrlReady
        ? "Configure a durable public HTTPS AGENT_PROFILE_BASE_URL."
        : "Marketplace is ready to seed.",
}, null, 2));

async function readDeployment() {
  try {
    return JSON.parse(await readFile(resolve(packageDirectory, "deployments/base-sepolia.json"), "utf8"));
  } catch (error) {
    if (error?.code === "ENOENT") return null;
    throw error;
  }
}
