// Deploys the InvestorRegistry (once per network) and exports the
// contract ABIs + bytecode for the backend.
//
// The backend then deploys one PropertyToken per property when the
// admin clicks "Tokenize" in the Admin Console.
//
//   Local:   npx hardhat node                (terminal 1, keep it running)
//            npm run deploy:local            (terminal 2)
//   Sepolia: npm run deploy:sepolia
//
// IMPORTANT: the account that runs this script becomes the owner of the
// registry. Put the SAME account's private key in backend/.env as
// PLATFORM_PRIVATE_KEY, otherwise the backend cannot verify wallets.

const fs = require("fs");
const path = require("path");
const hre = require("hardhat");

const OUTPUT_FILE = path.join(__dirname, "..", "..", "backend", "blockchain", "contracts.json");

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  const network = await hre.ethers.provider.getNetwork();

  console.log(`Network:  ${hre.network.name} (chainId ${network.chainId})`);
  console.log(`Deployer: ${deployer.address}`);

  const registry = await hre.ethers.deployContract("InvestorRegistry");
  await registry.waitForDeployment();
  const registryAddress = await registry.getAddress();
  console.log(`InvestorRegistry deployed to: ${registryAddress}`);

  const registryArtifact = await hre.artifacts.readArtifact("InvestorRegistry");
  const tokenArtifact = await hre.artifacts.readArtifact("PropertyToken");

  const output = {
    network: hre.network.name,
    chainId: Number(network.chainId),
    deployer: deployer.address,
    deployedAt: new Date().toISOString(),
    registryAddress,
    registryDeployTx: registry.deploymentTransaction()?.hash || null,
    InvestorRegistry: { abi: registryArtifact.abi },
    PropertyToken: { abi: tokenArtifact.abi, bytecode: tokenArtifact.bytecode },
  };

  fs.mkdirSync(path.dirname(OUTPUT_FILE), { recursive: true });
  fs.writeFileSync(OUTPUT_FILE, JSON.stringify(output, null, 2));
  console.log(`Saved ABIs and addresses to: ${OUTPUT_FILE}`);
  console.log("");
  console.log("Next: set PLATFORM_PRIVATE_KEY in backend/.env to the private key of the deployer above,");
  console.log("then restart the backend.");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});