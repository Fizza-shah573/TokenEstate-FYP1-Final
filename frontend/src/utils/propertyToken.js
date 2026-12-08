// Direct MetaMask -> smart contract calls (FYP-1 Final)
//
// Buying shares is signed by the INVESTOR'S OWN WALLET, not by the server:
// the browser talks straight to the PropertyToken contract through MetaMask.
// The investor pays the ETH and the gas, and the contract itself checks that
// the wallet is verified in the InvestorRegistry.
import { BrowserProvider, Contract, formatEther } from "ethers";

// Only the functions the website needs (a full ABI is not required)
export const PROPERTY_TOKEN_ABI = [
  "function buyShares(uint256 amount) payable",
  "function pricePerShareWei() view returns (uint256)",
  "function availableShares() view returns (uint256)",
  "function balanceOf(address owner) view returns (uint256)",
  "function paused() view returns (bool)",
  "function symbol() view returns (string)",
];

export const hasMetaMask = () => typeof window !== "undefined" && Boolean(window.ethereum);

// Turns MetaMask / contract errors into something an investor can act on
export const readableError = (err) => {
  const code = err?.code;
  const text = String(err?.reason || err?.shortMessage || err?.info?.error?.message || err?.message || "");

  if (code === 4001 || code === "ACTION_REJECTED") return "You rejected the request in MetaMask.";
  if (code === "INSUFFICIENT_FUNDS" || /insufficient funds/i.test(text)) {
    return "This wallet does not have enough test ETH to pay for the tokens and the gas fee.";
  }
  if (/Wallet is not verified/i.test(text)) {
    return "This wallet is not verified on-chain yet. Ask the admin to verify your account.";
  }
  if (/Not enough shares available/i.test(text)) return "There are not enough tokens left for sale.";
  if (/Recipient wallet is not verified/i.test(text)) {
    return "The recipient's wallet is not verified on-chain, so the contract rejected the transfer.";
  }
  if (/Sender wallet is not verified/i.test(text)) {
    return "Your wallet is no longer verified on-chain. Ask the admin to verify your account again.";
  }
  if (/Cannot send shares to the token contract/i.test(text)) {
    return "Tokens cannot be sent back to the property contract.";
  }
  if (/ERC20InsufficientBalance|transfer amount exceeds balance/i.test(text)) {
    return "You do not hold that many tokens.";
  }
  if (/Incorrect ETH amount/i.test(text)) return "The payment amount did not match the price. Please try again.";
  if (/EnforcedPause|paused/i.test(text)) return "Trading for this property is paused by the admin.";
  if (/could not decode result data|BAD_DATA/i.test(text)) {
    return "No contract was found at this address on the selected network. Check that MetaMask is on the right network.";
  }
  if (/network changed|chain .* mismatch/i.test(text)) return "The MetaMask network changed. Please try again.";
  return text || "The transaction could not be completed.";
};

// Asks MetaMask for the signer and makes sure the right account and network are selected
export const getSigner = async ({ expectedWallet, expectedChainId }) => {
  if (!hasMetaMask()) {
    throw new Error("MetaMask is not installed. Please install the MetaMask browser extension to continue.");
  }

  const provider = new BrowserProvider(window.ethereum);

  let accounts;
  try {
    accounts = await provider.send("eth_requestAccounts", []);
  } catch (err) {
    throw new Error(readableError(err));
  }
  const active = accounts?.[0];
  if (!active) throw new Error("No MetaMask account is connected.");

  if (expectedWallet && active.toLowerCase() !== expectedWallet.toLowerCase()) {
    throw new Error(
      `MetaMask is on a different account. Switch to the wallet linked to your TokenEstate account (${expectedWallet.slice(
        0,
        6
      )}...${expectedWallet.slice(-4)}) and try again.`
    );
  }

  if (expectedChainId) {
    const network = await provider.getNetwork();
    if (Number(network.chainId) !== Number(expectedChainId)) {
      // Try to switch automatically; if the network is unknown to MetaMask, ask the user
      try {
        await window.ethereum.request({
          method: "wallet_switchEthereumChain",
          params: [{ chainId: `0x${Number(expectedChainId).toString(16)}` }],
        });
      } catch {
        throw new Error(
          `MetaMask is on the wrong network. Switch it to the network with chain ID ${expectedChainId} and try again.`
        );
      }
      return new BrowserProvider(window.ethereum).getSigner();
    }
  }

  return provider.getSigner();
};

// Live price / availability straight from the contract, used to confirm the amount before paying
export const readSaleState = async (contractAddress, walletAddress) => {
  const provider = new BrowserProvider(window.ethereum);
  const token = new Contract(contractAddress, PROPERTY_TOKEN_ABI, provider);

  const [priceWei, available, paused, symbol, balance] = await Promise.all([
    token.pricePerShareWei(),
    token.availableShares(),
    token.paused(),
    token.symbol(),
    walletAddress ? token.balanceOf(walletAddress) : Promise.resolve(0n),
  ]);

  return {
    priceWei,
    priceEth: formatEther(priceWei),
    available: Number(available),
    paused,
    symbol,
    balance: Number(balance),
  };
};

// Sends the purchase transaction and waits for it to be mined
export const buyShares = async ({ contractAddress, amount, expectedWallet, expectedChainId, onStage }) => {
  const signer = await getSigner({ expectedWallet, expectedChainId });
  const token = new Contract(contractAddress, PROPERTY_TOKEN_ABI, signer);

  // Read the price again at the moment of purchase, so the ETH sent always matches
  const priceWei = await token.pricePerShareWei();
  const available = Number(await token.availableShares());
  if (amount > available) {
    throw new Error(`Only ${available} tokens are still available.`);
  }

  const cost = priceWei * BigInt(amount);

  onStage?.("confirm"); // waiting for the investor to approve in MetaMask
  let tx;
  try {
    tx = await token.buyShares(amount, { value: cost });
  } catch (err) {
    throw new Error(readableError(err));
  }

  onStage?.("mining"); // transaction sent, waiting for a block
  const receipt = await tx.wait();

  const balance = Number(await token.balanceOf(await signer.getAddress()));

  return {
    txHash: tx.hash,
    blockNumber: receipt.blockNumber,
    gasUsed: receipt.gasUsed?.toString(),
    totalPaidEth: formatEther(cost),
    newBalance: balance,
  };
};

