// FYP-2 Final — access-control and security test suite.
//
// PropertyToken.test.js (FYP-1 Final) proves the contract does the right thing
// when it is used correctly. This file is the other half of the security
// review: it proves the contract refuses to do the wrong thing when it is used
// incorrectly, maliciously, or by the wrong account.
//
// It is organised the way the review document is organised:
//   1. Access-control matrix      - who may call each privileged function
//   2. Ownership handover         - what happens when control changes hands
//   3. The registry as authority  - the allowlist is the only gate, and it holds
//   4. Supply and state integrity - invariants that must survive any sequence
//   5. Payment edge cases         - exact-value arithmetic, off-by-one wei
//   6. Pause behaviour            - what an emergency stop does and does not stop
//   7. Hostile counterparties     - reentrancy and contracts that reject ETH
//
// Run: npx hardhat test
const { expect } = require("chai");
const { ethers } = require("hardhat");

const PRICE = ethers.parseEther("0.01");
const TOTAL = 1000n;
const FOR_SALE = 600n;

describe("Security review: access control and edge cases", function () {
  let registry, token;
  let platform, propOwner, alice, bob, carol, outsider;

  const deployToken = async (overrides = {}) => {
    const args = {
      name: "Downtown Office Shares",
      symbol: "DOS",
      propertyId: "665f1c2b9a1e4b0012345678",
      propertyName: "Downtown Office Tower",
      totalShares: TOTAL,
      sharesForSale: FOR_SALE,
      price: PRICE,
      owner: propOwner.address,
      registry: await registry.getAddress(),
      ...overrides,
    };
    const deployed = await ethers.deployContract("PropertyToken", [
      args.name,
      args.symbol,
      args.propertyId,
      args.propertyName,
      args.totalShares,
      args.sharesForSale,
      args.price,
      args.owner,
      args.registry,
    ]);
    await deployed.waitForDeployment();
    return deployed;
  };

  beforeEach(async function () {
    // carol and outsider are never added to the registry
    [platform, propOwner, alice, bob, carol, outsider] = await ethers.getSigners();
    registry = await ethers.deployContract("InvestorRegistry");
    await registry.waitForDeployment();
    await registry.setEligibleBatch([propOwner.address, alice.address, bob.address], true);
    token = await deployToken();
  });

  // ─── 1. Access-control matrix ─────────────────────────────

  describe("Access-control matrix", function () {
    // Every privileged function, tried by every kind of account that is not
    // the platform. The point of writing it as a loop is that adding a new
    // privileged function to the contract and forgetting to guard it shows up
    // here as a failing test rather than as a note nobody wrote down.
    // The signers do not exist yet while the describe block is being read, so
    // each caller is looked up inside the test rather than captured here.
    const callers = [
      { label: "the property owner", get: () => propOwner },
      { label: "a verified investor", get: () => alice },
      { label: "an unverified wallet", get: () => carol },
    ];

    const privileged = [
      { label: "setPricePerShare", run: (as) => token.connect(as).setPricePerShare(PRICE * 2n) },
      { label: "pause", run: (as) => token.connect(as).pause() },
      { label: "unpause", run: (as) => token.connect(as).unpause() },
      { label: "withdrawFunds", run: (as) => token.connect(as).withdrawFunds(as.address) },
      { label: "transferOwnership", run: (as) => token.connect(as).transferOwnership(as.address) },
      { label: "renounceOwnership", run: (as) => token.connect(as).renounceOwnership() },
    ];

    privileged.forEach((fn) => {
      callers.forEach((caller) => {
        it(`${fn.label} is refused to ${caller.label}`, async function () {
          const signer = caller.get();
          await expect(fn.run(signer))
            .to.be.revertedWithCustomError(token, "OwnableUnauthorizedAccount")
            .withArgs(signer.address);
        });
      });
    });

    it("registry: setEligible is refused to every non-owner", async function () {
      for (const signer of [propOwner, alice, carol]) {
        await expect(registry.connect(signer).setEligible(carol.address, true))
          .to.be.revertedWithCustomError(registry, "OwnableUnauthorizedAccount")
          .withArgs(signer.address);
      }
    });

    it("registry: setEligibleBatch is refused to every non-owner", async function () {
      for (const signer of [propOwner, alice, carol]) {
        await expect(registry.connect(signer).setEligibleBatch([carol.address], true))
          .to.be.revertedWithCustomError(registry, "OwnableUnauthorizedAccount")
          .withArgs(signer.address);
      }
    });

    it("the property owner has no special powers over the contract, only over its own tokens", async function () {
      expect(await token.owner()).to.equal(platform.address);
      expect(await token.propertyOwner()).to.equal(propOwner.address);
      await expect(token.connect(propOwner).pause()).to.be.revertedWithCustomError(
        token,
        "OwnableUnauthorizedAccount"
      );
      // ...but it can move the shares it holds
      await expect(token.connect(propOwner).transfer(alice.address, 10n)).to.not.be.reverted;
    });
  });

  // ─── 2. Ownership handover ────────────────────────────────

  describe("Ownership handover", function () {
    it("the new owner gains control and the old owner loses it", async function () {
      await token.transferOwnership(outsider.address);
      expect(await token.owner()).to.equal(outsider.address);

      await expect(token.connect(outsider).pause()).to.not.be.reverted;
      await expect(token.pause()).to.be.revertedWithCustomError(token, "OwnableUnauthorizedAccount");
    });

    it("ownership cannot be handed to the zero address", async function () {
      await expect(token.transferOwnership(ethers.ZeroAddress)).to.be.revertedWithCustomError(
        token,
        "OwnableInvalidOwner"
      );
    });

    it("renouncing ownership permanently disables the admin functions", async function () {
      await token.renounceOwnership();
      expect(await token.owner()).to.equal(ethers.ZeroAddress);
      await expect(token.pause()).to.be.revertedWithCustomError(token, "OwnableUnauthorizedAccount");
      // Investors are unaffected: their tokens still move
      await token.connect(alice).approve(bob.address, 0);
      await expect(token.connect(propOwner).transfer(alice.address, 5n)).to.not.be.reverted;
    });

    it("changing the registry owner changes who can verify wallets", async function () {
      await registry.transferOwnership(outsider.address);
      await expect(registry.setEligible(carol.address, true)).to.be.revertedWithCustomError(
        registry,
        "OwnableUnauthorizedAccount"
      );
      await registry.connect(outsider).setEligible(carol.address, true);
      expect(await registry.isEligible(carol.address)).to.equal(true);
    });
  });

  // ─── 3. The registry is the only gate, and it holds ───────

  describe("The investor registry as the single authority", function () {
    it("a token pointed at a different registry honours that registry, not this one", async function () {
      const otherRegistry = await ethers.deployContract("InvestorRegistry");
      await otherRegistry.waitForDeployment();
      await otherRegistry.setEligibleBatch([propOwner.address, carol.address], true);

      const otherToken = await deployToken({ registry: await otherRegistry.getAddress() });

      // carol is eligible there but not here
      await expect(
        otherToken.connect(carol).buyShares(1n, { value: PRICE })
      ).to.not.be.reverted;
      await expect(token.connect(carol).buyShares(1n, { value: PRICE })).to.be.revertedWith(
        "Wallet is not verified"
      );
    });

    it("removing eligibility freezes a wallet in both directions", async function () {
      await token.connect(alice).buyShares(10n, { value: PRICE * 10n });
      await registry.setEligible(alice.address, false);

      // cannot send
      await expect(token.connect(alice).transfer(bob.address, 1n)).to.be.revertedWith(
        "Sender wallet is not verified"
      );
      // cannot receive
      await expect(token.connect(bob).transfer(alice.address, 0n)).to.be.revertedWith(
        "Recipient wallet is not verified"
      );
      // ...but the balance is untouched: suspension is not confiscation
      expect(await token.balanceOf(alice.address)).to.equal(10n);
    });

    it("re-verifying a wallet restores it with its balance intact", async function () {
      await token.connect(alice).buyShares(10n, { value: PRICE * 10n });
      await registry.setEligible(alice.address, false);
      await registry.setEligible(alice.address, true);

      await expect(token.connect(alice).transfer(bob.address, 4n)).to.not.be.reverted;
      expect(await token.balanceOf(alice.address)).to.equal(6n);
      expect(await token.balanceOf(bob.address)).to.equal(4n);
    });

    it("an unverified contract wallet is blocked exactly like an unverified account", async function () {
      const hostile = await ethers.deployContract("UnverifiedContractWallet");
      await hostile.waitForDeployment();

      await expect(
        hostile.tryBuy(await token.getAddress(), 1n, { value: PRICE })
      ).to.be.revertedWith("Wallet is not verified");
    });

    it("eligibility is checked at the moment of the transfer, not at approval time", async function () {
      await token.connect(alice).buyShares(10n, { value: PRICE * 10n });
      await token.connect(alice).approve(bob.address, 10n);

      // The approval was given while alice was verified; she is suspended afterwards
      await registry.setEligible(alice.address, false);
      await expect(token.connect(bob).transferFrom(alice.address, bob.address, 5n)).to.be.revertedWith(
        "Sender wallet is not verified"
      );
    });

    it("an unlimited approval still cannot reach an unverified recipient", async function () {
      await token.connect(alice).buyShares(10n, { value: PRICE * 10n });
      await token.connect(alice).approve(bob.address, ethers.MaxUint256);
      await expect(token.connect(bob).transferFrom(alice.address, carol.address, 1n)).to.be.revertedWith(
        "Recipient wallet is not verified"
      );
    });
  });

  // ─── 4. Supply and state integrity ────────────────────────

  describe("Supply and state integrity", function () {
    it("there is no way to create or destroy tokens after deployment", async function () {
      const before = await token.totalSupply();

      await token.connect(alice).buyShares(50n, { value: PRICE * 50n });
      await token.connect(alice).transfer(bob.address, 20n);
      await token.setPricePerShare(PRICE * 3n);
      await token.pause();
      await token.unpause();

      expect(await token.totalSupply()).to.equal(before);
      expect(await token.totalSupply()).to.equal(TOTAL);
      // The contract exposes no mint and no burn
      expect(token.interface.fragments.some((f) => f.name === "mint")).to.equal(false);
      expect(token.interface.fragments.some((f) => f.name === "burn")).to.equal(false);
    });

    it("every balance always adds up to the total supply", async function () {
      await token.connect(alice).buyShares(100n, { value: PRICE * 100n });
      await token.connect(alice).transfer(bob.address, 40n);
      await token.connect(propOwner).transfer(bob.address, 25n);

      const wallets = [
        await token.getAddress(),
        propOwner.address,
        alice.address,
        bob.address,
      ];
      const balances = await Promise.all(wallets.map((w) => token.balanceOf(w)));
      const sum = balances.reduce((total, b) => total + b, 0n);

      expect(sum).to.equal(await token.totalSupply());
    });

    it("sold + available + retained always equals the total shares", async function () {
      await token.connect(alice).buyShares(123n, { value: PRICE * 123n });

      const sold = await token.sharesSold();
      const available = await token.availableShares();
      const retained = TOTAL - FOR_SALE;

      expect(sold + available + retained).to.equal(await token.totalShares());
      expect(sold).to.equal(123n);
      expect(available).to.equal(FOR_SALE - 123n);
    });

    it("sharesSold can never exceed sharesForSale", async function () {
      await token.connect(alice).buyShares(FOR_SALE, { value: PRICE * FOR_SALE });
      expect(await token.sharesSold()).to.equal(FOR_SALE);
      await expect(token.connect(bob).buyShares(1n, { value: PRICE })).to.be.revertedWith(
        "Not enough shares available"
      );
      expect(await token.sharesSold()).to.equal(await token.sharesForSale());
    });

    it("retained shares bought back by an investor do not reopen the sale pool", async function () {
      await token.connect(propOwner).transfer(alice.address, 50n);
      expect(await token.sharesSold()).to.equal(0n);
      expect(await token.availableShares()).to.equal(FOR_SALE);
    });

    it("the immutable deployment facts cannot be changed by anyone", async function () {
      expect(await token.totalShares()).to.equal(TOTAL);
      expect(await token.sharesForSale()).to.equal(FOR_SALE);
      expect(await token.propertyOwner()).to.equal(propOwner.address);
      // No setter is exposed for any of them
      const names = token.interface.fragments.filter((f) => f.type === "function").map((f) => f.name);
      expect(names).to.not.include("setTotalShares");
      expect(names).to.not.include("setPropertyOwner");
      expect(names).to.not.include("setRegistry");
    });
  });

  // ─── 5. Payment edge cases ────────────────────────────────

  describe("Payment edge cases", function () {
    it("one wei too little is refused", async function () {
      await expect(
        token.connect(alice).buyShares(5n, { value: PRICE * 5n - 1n })
      ).to.be.revertedWith("Incorrect ETH amount");
    });

    it("one wei too much is refused", async function () {
      await expect(
        token.connect(alice).buyShares(5n, { value: PRICE * 5n + 1n })
      ).to.be.revertedWith("Incorrect ETH amount");
    });

    it("a price change makes an in-flight purchase at the old price fail", async function () {
      const oldCost = PRICE * 10n;
      await token.setPricePerShare(PRICE * 2n);
      await expect(token.connect(alice).buyShares(10n, { value: oldCost })).to.be.revertedWith(
        "Incorrect ETH amount"
      );
      await expect(token.connect(alice).buyShares(10n, { value: PRICE * 2n * 10n })).to.not.be.reverted;
    });

    it("a failed purchase leaves no ETH behind in the contract", async function () {
      const address = await token.getAddress();
      await expect(
        token.connect(carol).buyShares(1n, { value: PRICE })
      ).to.be.revertedWith("Wallet is not verified");
      expect(await ethers.provider.getBalance(address)).to.equal(0n);
    });

    it("the contract's ETH balance always equals price x shares sold", async function () {
      await token.connect(alice).buyShares(7n, { value: PRICE * 7n });
      await token.connect(bob).buyShares(3n, { value: PRICE * 3n });
      expect(await ethers.provider.getBalance(await token.getAddress())).to.equal(PRICE * 10n);
    });

    it("withdrawing empties the contract and a second withdrawal is refused", async function () {
      await token.connect(alice).buyShares(10n, { value: PRICE * 10n });
      await token.withdrawFunds(platform.address);
      expect(await ethers.provider.getBalance(await token.getAddress())).to.equal(0n);
      await expect(token.withdrawFunds(platform.address)).to.be.revertedWith("No funds to withdraw");
    });

    it("withdrawing to the zero address is refused", async function () {
      await token.connect(alice).buyShares(1n, { value: PRICE });
      await expect(token.withdrawFunds(ethers.ZeroAddress)).to.be.revertedWith("Invalid address");
    });
  });

  // ─── 6. Pause behaviour ───────────────────────────────────

  describe("What an emergency stop does and does not stop", function () {
    beforeEach(async function () {
      await token.connect(alice).buyShares(20n, { value: PRICE * 20n });
      await token.pause();
    });

    it("stops purchases", async function () {
      await expect(token.connect(bob).buyShares(1n, { value: PRICE })).to.be.revertedWithCustomError(
        token,
        "EnforcedPause"
      );
    });

    it("stops transfers between investors", async function () {
      await expect(token.connect(alice).transfer(bob.address, 1n)).to.be.revertedWithCustomError(
        token,
        "EnforcedPause"
      );
    });

    it("stops transferFrom as well as transfer", async function () {
      await token.connect(alice).approve(bob.address, 5n);
      await expect(
        token.connect(bob).transferFrom(alice.address, bob.address, 5n)
      ).to.be.revertedWithCustomError(token, "EnforcedPause");
    });

    it("does not stop reading balances or property information", async function () {
      expect(await token.balanceOf(alice.address)).to.equal(20n);
      expect(await token.paused()).to.equal(true);
      await expect(token.getPropertyInfo()).to.not.be.reverted;
    });

    it("does not stop the platform withdrawing the collected ETH", async function () {
      await expect(token.withdrawFunds(platform.address)).to.not.be.reverted;
    });

    it("pausing twice is refused, and unpausing restores normal service", async function () {
      await expect(token.pause()).to.be.revertedWithCustomError(token, "EnforcedPause");
      await token.unpause();
      await expect(token.connect(alice).transfer(bob.address, 1n)).to.not.be.reverted;
      await expect(token.unpause()).to.be.revertedWithCustomError(token, "ExpectedPause");
    });
  });

  // ─── 7. Hostile counterparties ────────────────────────────

  describe("Hostile counterparties", function () {
    it("withdrawal to a contract that refuses ETH reverts instead of losing the money", async function () {
      const rejecting = await ethers.deployContract("RejectingReceiver");
      await rejecting.waitForDeployment();

      await token.connect(alice).buyShares(10n, { value: PRICE * 10n });
      await expect(token.withdrawFunds(await rejecting.getAddress())).to.be.revertedWith("Withdraw failed");

      // The ETH is still safely in the token contract
      expect(await ethers.provider.getBalance(await token.getAddress())).to.equal(PRICE * 10n);
    });

    it("a reentrant withdrawal is stopped by the reentrancy guard", async function () {
      const attacker = await ethers.deployContract("ReentrantWithdrawer", [await token.getAddress()]);
      await attacker.waitForDeployment();

      await token.connect(alice).buyShares(10n, { value: PRICE * 10n });
      // Hand control to the attacker: the worst realistic case
      await token.transferOwnership(await attacker.getAddress());

      await expect(attacker.attack()).to.be.revertedWith("Withdraw failed");
      expect(await ethers.provider.getBalance(await token.getAddress())).to.equal(PRICE * 10n);
    });

    it("the sale pool cannot be drained by approving someone to spend it", async function () {
      const address = await token.getAddress();
      // Nobody holds an allowance over the contract's own balance
      expect(await token.allowance(address, platform.address)).to.equal(0n);
      await expect(
        token.transferFrom(address, platform.address, 1n)
      ).to.be.revertedWithCustomError(token, "ERC20InsufficientAllowance");
    });

    it("sending ETH directly to the contract does not buy anything", async function () {
      await expect(
        alice.sendTransaction({ to: await token.getAddress(), value: PRICE })
      ).to.be.reverted;
      expect(await token.balanceOf(alice.address)).to.equal(0n);
    });
  });
});
