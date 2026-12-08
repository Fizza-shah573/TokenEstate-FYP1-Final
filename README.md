# TokenEstate — Blockchain-Based Real Estate Tokenization

Final Year Project (BSCS) — **Fizza Syed & Sinzal Saleem**

A platform where verified real estate is divided into ERC-20 tokens so investors can own
fractions of a property, with ownership recorded on a public blockchain.

> **Repository scope: FYP-1 Final (Weeks 9–16).**
> Push this repository for the FYP-1 Final review. It contains FYP-1 Mid plus
> everything listed under FYP-1 Final below, and nothing from the later phases.

---

## What is in this phase

### Carried over from FYP-1 Mid (Weeks 1–8)
- Role-based authentication: single admin (credentials) and investor / property owner accounts
- Email one-time-code (2FA) login
- MetaMask wallet login and wallet linking
- Property listing by verified owners (name, description, images, location, price per token, total tokens, tokens for sale)
- Owner edits to a live listing go to the admin as a change request, shown field by field with the current value beside the proposed one
- Admin verification of users and properties
- React frontend, Express + MongoDB backend, Hardhat development environment

One change was made to this phase's work, on purpose. Property listings are now
created by their **owners** only; the administrator reviews, approves and
tokenizes them but can no longer register a listing. On a real platform the
owner is the party making the claim about their property, and an administrator
who could both create and approve a listing would mean nobody independent had
ever checked it. Everything else from FYP-1 Mid — the pages, the flows and the
look of the site — is unchanged.

### Added in FYP-1 Final (Weeks 9–16)
| Work-division item | Where it lives |
|---|---|
| ERC-20 token contract for fractional property shares | `blockchain/contracts/PropertyToken.sol`, `InvestorRegistry.sol` |
| Fractional token issuance tied to a registered property | Admin Console → **Tokenize** → `blockchainController.tokenizeProperty` |
| Basic investment workflow: investor buys shares at a fixed price | Property page → **Buy Tokens** → `PropertyToken.buyShares()` |
| Wallet-to-contract integration (MetaMask ↔ smart contract) | `frontend/src/utils/propertyToken.js`, `components/BuyTokensModal` |
| Unit tests: valid and invalid transactions | `blockchain/test/PropertyToken.test.js` |
| Unit tests: access control | `blockchain/test/AccessControl.test.js` |
| Deploy contracts to a public testnet (Sepolia) | `npm run deploy:sepolia` |
| Integrated prototype demo (frontend ↔ backend ↔ contract) | On-Chain Verification panel on every property page |

Also in this repository, moved forward from FYP-2 Mid so the three phases carry a
fair share of the work:

| Item | Where it lives |
|---|---|
| Investor dashboard: balances and holdings per property | **Profile → My Property Tokens** → `GET /api/users/me/holdings` |
| Transaction history derived from smart contract events | **Profile → Transaction History** → `GET /api/users/me/transactions` |
| Purchase history and ownership records pulled from the blockchain | Property page → **Token Holders** and **Token Ownership Ledger** |
| Live On-Chain Activity feed on the marketplace | Home page → `GET /api/blockchain/activity`, read back from contract events |
| A real "page not found" page | `pages/NotFound` |

Access control is enforced by the contracts themselves: `InvestorRegistry.sol` holds the
wallets the admin has verified, and `PropertyToken` refuses purchases and transfers from
any wallet that is not in it.

Nothing on the dashboard or the holders table is stored only in our database: holdings,
history and holders are read back from the contract's own events and balances, so the
panel can check any figure against the chain.

**Deliberately not in this repository:** ownership transfer between investors. That is the
FYP-2 Final deliverable. The profile shows what a wallet holds and how it got there; the
button to send tokens to another wallet arrives in the final phase.

---

## Architecture

```
frontend/    React app. Talks to the backend for data, and directly to the
             smart contract through MetaMask when an investor buys tokens.
backend/     Express API + MongoDB (Mongoose). Deploys a PropertyToken contract
             per property and keeps the on-chain investor registry in step with
             the admin's verification decisions.
blockchain/  Hardhat project: Solidity contracts, unit tests, deploy script.
```

**Why blockchain and not only a database:** token balances, the issuance of every token and
every transfer are recorded on a public chain, so anyone can verify ownership independently
of TokenEstate's own database. The transfer rules (verified wallets only, fixed price,
no over-selling) are enforced by the contract, not by our server.

**What the blockchain does *not* prove:** that the uploaded property documents are genuine,
or that a token is legal title to the property. Those are checked off-chain by the admin,
and the interface says so.

---

## Running the project locally

You need **Node.js 18+**, **MongoDB** (local or Atlas) and the **MetaMask** browser extension.

### 1. Install
```bash
cd blockchain && npm install
cd ../backend  && npm install
cd ../frontend && npm install
```

### 2. Configure
```bash
cp backend/.env.example backend/.env
```
Open `backend/.env` and set `MONGO_URI` and `JWT_SECRET`. The blockchain values already
point at the local Hardhat node and can be left as they are.

### 3. Create the admin (once)
```bash
cd backend
npm run create-admin
```

### 4. Start everything (4 terminals)
```bash
# 1 — local blockchain, leave running
cd blockchain && npm run node

# 2 — deploy the registry and export the ABIs to the backend
cd blockchain && npm run deploy:local

# 3 — API
cd backend && npm run dev

# 4 — web app
cd frontend && npm start
```

Open **http://localhost:3000** (not the `192.168.x.x` address, or the browser will be
blocked by CORS).

### 5. MetaMask
- Add a network: **Hardhat Local**, RPC `http://127.0.0.1:8545`, Chain ID `31337`, symbol `ETH`.
- Import a couple of the test accounts printed by `npm run node` (use Account #1, #2, …).
  **Account #0 is the platform wallet** used by the backend — do not use it as an investor.
- After restarting the node, go to MetaMask → Settings → Advanced → **Clear activity tab data**.

### If you restart the Hardhat node
A restarted node starts with an empty blockchain, so previously deployed contracts no longer exist:
```bash
cd blockchain && npm run deploy:local
cd ../backend && npm run reset-chain-data
```
Then restart the backend, click **Sync verified wallets** in the admin pages, and tokenize again.

---

## Demonstration walkthrough

1. **Admin Console** shows *Blockchain connected*, the network and the platform wallet balance.
2. An investor signs up, logs in with the emailed code, and links a MetaMask wallet in **Profile**.
3. The admin **verifies** that investor; their wallet is written to the on-chain `InvestorRegistry`
   and the row shows *Eligible on-chain*.
4. A property owner lists a property; the admin approves it.
5. The admin clicks **Tokenize**, chooses a symbol and an ETH price, and deploys. The retained
   shares are minted to the owner's wallet and the shares for sale to the contract.
6. The property page shows the **On-Chain Verification** panel: contract address, live supply,
   the issuance records with transaction hashes, and a check that the chain and the database agree.
7. The investor opens the property and clicks **Buy Tokens**, enters an amount and approves in
   MetaMask. The ETH leaves their wallet, the tokens arrive, and the transaction hash is shown.
8. An **unverified** investor sees the Buy button disabled with the reason.
9. The investor opens **Profile**: the holding, the ownership percentage and the purchase
   appear in **My Transaction History**.
10. The property page's **Token Holders** and **Token Ownership Ledger** show every wallet and
    every movement, adding up to the total supply.
11. Back on the **marketplace home page**, the **Live On-Chain Activity** panel now lists that
    purchase with the buyer's wallet and the transaction hash — read back from the contract,
    not from the database.

---

## Testing

```bash
cd blockchain
npx hardhat test
```

Two suites run.

`PropertyToken.test.js` checks that the contracts do the right thing: deployment and
fractional issuance, invalid constructor inputs, purchases (payment amount, availability
and verification checks), transfer restrictions, owner-only functions, pausing and
withdrawals.

`AccessControl.test.js` checks that they refuse to do the wrong thing: an access-control
matrix of every privileged function against the property owner, a verified investor and an
unverified wallet; ownership handover; the registry as the single authority; supply
invariants after an arbitrary sequence of operations; payment errors down to a single wei;
pause behaviour; and hostile counterparties, including a contract that refuses ETH and a
reentrancy attempt.

Between them they cover the work-division line *"unit tests for smart contract functions
(valid/invalid transactions, access control)"*.

Integration testing across the whole stack is the FYP-2 Mid deliverable and is not in this
repository.

---

## Deploying to the Sepolia testnet

1. `cp blockchain/.env.example blockchain/.env` and fill in a Sepolia RPC URL and the private
   key of a **test** wallet holding Sepolia ETH.
2. `cd blockchain && npm run deploy:sepolia`
3. In `backend/.env`, set `BLOCKCHAIN_RPC_URL` to the same Sepolia URL and
   `PLATFORM_PRIVATE_KEY` to the same test key, then restart the backend.

Etherscan links switch on automatically once the chain ID is Sepolia's.
