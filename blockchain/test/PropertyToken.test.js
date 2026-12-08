// Unit tests for InvestorRegistry + PropertyToken (FYP-1 Final)
// Run: npx hardhat test
const { expect } = require("chai");
const { ethers } = require("hardhat");

const PRICE = ethers.parseEther("0.01"); // price of one share in wei
const TOTAL = 1000n;
const FOR_SALE = 600n;
const RETAINED = TOTAL - FOR_SALE;

describe("InvestorRegistry", function () {
  let registry, platform, alice, bob;

  beforeEach(async function () {
    [platform, alice, bob] = await ethers.getSigners();
    registry = await ethers.deployContract("InvestorRegistry");
    await registry.waitForDeployment();
  });

  it("sets the deployer as owner", async function () {
    expect(await registry.owner()).to.equal(platform.address);
  });

  it("wallets are not eligible by default", async function () {
    expect(await registry.isEligible(alice.address)).to.equal(false);
  });

  it("owner can mark a wallet eligible and emits an event", async function () {
    await expect(registry.setEligible(alice.address, true))
      .to.emit(registry, "EligibilityUpdated")
      .withArgs(alice.address, true);
    expect(await registry.isEligible(alice.address)).to.equal(true);
  });

  it("owner can remove eligibility", async function () {
    await registry.setEligible(alice.address, true);
    await registry.setEligible(alice.address, false);
    expect(await registry.isEligible(alice.address)).to.equal(false);
  });

  it("owner can update several wallets in one transaction", async function () {
    await registry.setEligibleBatch([alice.address, bob.address], true);
    expect(await registry.isEligible(alice.address)).to.equal(true);
    expect(await registry.isEligible(bob.address)).to.equal(true);
  });

  it("rejects the zero address", async function () {
    await expect(registry.setEligible(ethers.ZeroAddress, true)).to.be.revertedWith("Invalid wallet");
  });

  it("non-owner cannot change eligibility", async function () {
    await expect(registry.connect(alice).setEligible(alice.address, true))
      .to.be.revertedWithCustomError(registry, "OwnableUnauthorizedAccount")
      .withArgs(alice.address);
  });
});

describe("PropertyToken", function () {
  let registry, token, platform, propOwner, alice, bob, carol;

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
    return ethers.deployContract("PropertyToken", [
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
  };

  beforeEach(async function () {
    // carol is never verified
    [platform, propOwner, alice, bob, carol] = await ethers.getSigners();
    registry = await ethers.deployContract("InvestorRegistry");
    await registry.waitForDeployment();
    await registry.setEligibleBatch([propOwner.address, alice.address, bob.address], true);

    token = await deployToken();
    await token.waitForDeployment();
  });

  // ─── Deployment & fractional issuance ───────────────

  describe("Deployment and fractional issuance", function () {
    it("stores name, symbol and property details", async function () {
      expect(await token.name()).to.equal("Downtown Office Shares");
      expect(await token.symbol()).to.equal("DOS");
      expect(await token.propertyName()).to.equal("Downtown Office Tower");
      expect(await token.propertyId()).to.equal("665f1c2b9a1e4b0012345678");
      expect(await token.propertyOwner()).to.equal(propOwner.address);
      expect(await token.registry()).to.equal(await registry.getAddress());
    });

    it("uses 0 decimals so 1 token = 1 share", async function () {
      expect(await token.decimals()).to.equal(0);
    });

    it("total supply equals total shares", async function () {
      expect(await token.totalSupply()).to.equal(TOTAL);
      expect(await token.totalShares()).to.equal(TOTAL);
    });

    it("issues retained shares to the owner and the rest to the contract", async function () {
      expect(await token.balanceOf(propOwner.address)).to.equal(RETAINED);
      expect(await token.balanceOf(await token.getAddress())).to.equal(FOR_SALE);
      expect(await token.availableShares()).to.equal(FOR_SALE);
      expect(await token.sharesSold()).to.equal(0);
    });

    it("emits mint Transfer events from the zero address", async function () {
      const tx = token.deploymentTransaction();
      await expect(tx).to.emit(token, "Transfer").withArgs(ethers.ZeroAddress, propOwner.address, RETAINED);
      await expect(tx)
        .to.emit(token, "Transfer")
        .withArgs(ethers.ZeroAddress, await token.getAddress(), FOR_SALE);
    });

    it("mints nothing to the owner when all shares are for sale", async function () {
      const all = await deployToken({ sharesForSale: TOTAL, owner: ethers.ZeroAddress });
      expect(await all.balanceOf(await all.getAddress())).to.equal(TOTAL);
      expect(await all.totalSupply()).to.equal(TOTAL);
    });

    it("platform wallet is the contract owner", async function () {
      expect(await token.owner()).to.equal(platform.address);
    });

    it("returns property info in one call", async function () {
      const info = await token.getPropertyInfo();
      expect(info._totalShares).to.equal(TOTAL);
      expect(info._sharesForSale).to.equal(FOR_SALE);
      expect(info._sharesSold).to.equal(0);
      expect(info._availableShares).to.equal(FOR_SALE);
      expect(info._pricePerShareWei).to.equal(PRICE);
      expect(info._propertyOwner).to.equal(propOwner.address);
      expect(info._paused).to.equal(false);
    });

    it("calculates ownership in basis points", async function () {
      // 400 of 1000 = 40% = 4000 basis points
      expect(await token.ownershipBasisPoints(propOwner.address)).to.equal(4000);
      expect(await token.ownershipBasisPoints(alice.address)).to.equal(0);
    });
  });

  describe("Invalid deployment", function () {
    it("rejects zero total shares", async function () {
      await expect(deployToken({ totalShares: 0, sharesForSale: 0 })).to.be.revertedWith(
        "Total shares must be greater than zero"
      );
    });

    it("rejects zero shares for sale", async function () {
      await expect(deployToken({ sharesForSale: 0 })).to.be.revertedWith(
        "Shares for sale must be greater than zero"
      );
    });

    it("rejects shares for sale above total shares", async function () {
      await expect(deployToken({ sharesForSale: TOTAL + 1n })).to.be.revertedWith(
        "Shares for sale exceed total shares"
      );
    });

    it("rejects a zero price", async function () {
      await expect(deployToken({ price: 0 })).to.be.revertedWith("Price must be greater than zero");
    });

    it("rejects a missing registry", async function () {
      await expect(deployToken({ registry: ethers.ZeroAddress })).to.be.revertedWith("Registry address required");
    });

    it("requires an owner wallet when shares are retained", async function () {
      await expect(deployToken({ owner: ethers.ZeroAddress })).to.be.revertedWith(
        "Owner wallet required for retained shares"
      );
    });
  });

  // ─── Purchase ───────────────────────────────────────

  describe("buyShares", function () {
    it("verified investor buys shares at the fixed price", async function () {
      const amount = 10n;
      await expect(token.connect(alice).buyShares(amount, { value: amount * PRICE }))
        .to.emit(token, "SharesPurchased")
        .withArgs(alice.address, amount, PRICE, amount * PRICE);

      expect(await token.balanceOf(alice.address)).to.equal(amount);
      expect(await token.availableShares()).to.equal(FOR_SALE - amount);
      expect(await token.sharesSold()).to.equal(amount);
      expect(await token.totalSupply()).to.equal(TOTAL); // supply never changes
    });

    it("moves the ETH from the buyer to the contract", async function () {
      const amount = 5n;
      await expect(token.connect(alice).buyShares(amount, { value: amount * PRICE })).to.changeEtherBalances(
        [alice, token],
        [-(amount * PRICE), amount * PRICE]
      );
    });

    it("rejects an unverified wallet", async function () {
      await expect(token.connect(carol).buyShares(1, { value: PRICE })).to.be.revertedWith("Wallet is not verified");
    });

    it("rejects a zero amount", async function () {
      await expect(token.connect(alice).buyShares(0, { value: 0 })).to.be.revertedWith(
        "Amount must be greater than zero"
      );
    });

    it("rejects too little ETH", async function () {
      await expect(token.connect(alice).buyShares(2, { value: PRICE })).to.be.revertedWith("Incorrect ETH amount");
    });

    it("rejects too much ETH", async function () {
      await expect(token.connect(alice).buyShares(1, { value: PRICE * 2n })).to.be.revertedWith(
        "Incorrect ETH amount"
      );
    });

    it("rejects buying more than available", async function () {
      const amount = FOR_SALE + 1n;
      await expect(token.connect(alice).buyShares(amount, { value: amount * PRICE })).to.be.revertedWith(
        "Not enough shares available"
      );
    });

    it("can sell out exactly", async function () {
      await token.connect(alice).buyShares(FOR_SALE, { value: FOR_SALE * PRICE });
      expect(await token.availableShares()).to.equal(0);
      await expect(token.connect(bob).buyShares(1, { value: PRICE })).to.be.revertedWith(
        "Not enough shares available"
      );
    });

    it("stops a wallet that loses verification", async function () {
      await registry.setEligible(alice.address, false);
      await expect(token.connect(alice).buyShares(1, { value: PRICE })).to.be.revertedWith("Wallet is not verified");
    });

    it("plain ETH transfers to the contract are rejected", async function () {
      await expect(alice.sendTransaction({ to: await token.getAddress(), value: PRICE })).to.be.reverted;
    });
  });

  // ─── Ownership transfer ─────────────────────────────

  describe("Transfers between wallets", function () {
    beforeEach(async function () {
      await token.connect(alice).buyShares(20, { value: 20n * PRICE });
    });

    it("transfers between verified wallets and updates balances", async function () {
      await expect(token.connect(alice).transfer(bob.address, 5)).to.changeTokenBalances(
        token,
        [alice, bob],
        [-5, 5]
      );
      expect(await token.totalSupply()).to.equal(TOTAL);
    });

    it("property owner can transfer retained shares to a verified wallet", async function () {
      await token.connect(propOwner).transfer(bob.address, 50);
      expect(await token.balanceOf(bob.address)).to.equal(50);
      expect(await token.balanceOf(propOwner.address)).to.equal(RETAINED - 50n);
    });

    it("blocks transfers to an unverified wallet", async function () {
      await expect(token.connect(alice).transfer(carol.address, 1)).to.be.revertedWith(
        "Recipient wallet is not verified"
      );
    });

    it("blocks transfers from a wallet that lost verification", async function () {
      await registry.setEligible(alice.address, false);
      await expect(token.connect(alice).transfer(bob.address, 1)).to.be.revertedWith(
        "Sender wallet is not verified"
      );
    });

    it("blocks sending shares back to the token contract", async function () {
      await expect(token.connect(alice).transfer(await token.getAddress(), 1)).to.be.revertedWith(
        "Cannot send shares to the token contract"
      );
    });

    it("blocks transferring more than the balance", async function () {
      await expect(token.connect(alice).transfer(bob.address, 21))
        .to.be.revertedWithCustomError(token, "ERC20InsufficientBalance");
    });

    it("transferFrom with approval follows the same rules", async function () {
      await token.connect(alice).approve(bob.address, 10);
      await token.connect(bob).transferFrom(alice.address, bob.address, 10);
      expect(await token.balanceOf(bob.address)).to.equal(10);

      await token.connect(alice).approve(bob.address, 5);
      await expect(token.connect(bob).transferFrom(alice.address, carol.address, 5)).to.be.revertedWith(
        "Recipient wallet is not verified"
      );
    });

    it("nobody can move the unsold shares out of the contract", async function () {
      await expect(
        token.connect(platform).transferFrom(await token.getAddress(), platform.address, 1)
      ).to.be.revertedWithCustomError(token, "ERC20InsufficientAllowance");
    });
  });

  // ─── Admin controls & authorization ─────────────────

  describe("Admin controls", function () {
    it("owner can change the price", async function () {
      const newPrice = ethers.parseEther("0.02");
      await expect(token.setPricePerShare(newPrice)).to.emit(token, "PriceUpdated").withArgs(PRICE, newPrice);
      expect(await token.pricePerShareWei()).to.equal(newPrice);
    });

    it("rejects a zero price update", async function () {
      await expect(token.setPricePerShare(0)).to.be.revertedWith("Price must be greater than zero");
    });

    it("non-owner cannot change the price", async function () {
      await expect(token.connect(alice).setPricePerShare(1))
        .to.be.revertedWithCustomError(token, "OwnableUnauthorizedAccount")
        .withArgs(alice.address);
    });

    it("pause blocks purchases and transfers, unpause restores them", async function () {
      await token.connect(alice).buyShares(2, { value: 2n * PRICE });
      await token.pause();

      await expect(token.connect(alice).buyShares(1, { value: PRICE })).to.be.revertedWithCustomError(
        token,
        "EnforcedPause"
      );
      await expect(token.connect(alice).transfer(bob.address, 1)).to.be.revertedWithCustomError(
        token,
        "EnforcedPause"
      );

      await token.unpause();
      await token.connect(alice).transfer(bob.address, 1);
      expect(await token.balanceOf(bob.address)).to.equal(1);
    });

    it("non-owner cannot pause", async function () {
      await expect(token.connect(alice).pause()).to.be.revertedWithCustomError(token, "OwnableUnauthorizedAccount");
    });

    it("owner withdraws collected ETH", async function () {
      await token.connect(alice).buyShares(10, { value: 10n * PRICE });
      await expect(token.withdrawFunds(platform.address))
        .to.emit(token, "FundsWithdrawn")
        .withArgs(platform.address, 10n * PRICE);
      expect(await ethers.provider.getBalance(await token.getAddress())).to.equal(0);
    });

    it("withdraw fails when there are no funds", async function () {
      await expect(token.withdrawFunds(platform.address)).to.be.revertedWith("No funds to withdraw");
    });

    it("non-owner cannot withdraw", async function () {
      await token.connect(alice).buyShares(1, { value: PRICE });
      await expect(token.connect(alice).withdrawFunds(alice.address)).to.be.revertedWithCustomError(
        token,
        "OwnableUnauthorizedAccount"
      );
    });
  });
});
