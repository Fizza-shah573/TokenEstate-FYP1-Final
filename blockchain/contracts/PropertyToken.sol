// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

// ============================================================
// PropertyToken.sol: ERC-20 fractional shares of ONE property
// ============================================================
// Fractional ownership model:
//   1 token = 1 share of the property (decimals = 0)
//   totalSupply() is always equal to totalShares
//
// Fractional issuance happens once, in the constructor:
//   - (totalShares - sharesForSale) tokens -> property owner's wallet
//   - sharesForSale tokens               -> held by this contract,
//                                           waiting to be bought
//
// Investment workflow (used in FYP-II):
//   - buyShares(): an eligible investor pays exactly
//     amount * pricePerShareWei (test-network ETH) and receives the
//     tokens from this contract.
//   - transfer(): wallet-to-wallet transfers are allowed only
//     between wallets that are eligible in the InvestorRegistry.
//
// What the blockchain does NOT prove: that the property documents
// are genuine or that a token is legally recognised title. Those
// checks are done off-chain by the admin.
// ============================================================

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/Pausable.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

interface IInvestorRegistry {
    function isEligible(address wallet) external view returns (bool);
}

contract PropertyToken is ERC20, Ownable, Pausable, ReentrancyGuard {
    // Not "immutable": _update() reads it and runs during the constructor's _mint calls
    IInvestorRegistry public registry;

    string public propertyId;    // MongoDB _id of the property (links on-chain <-> database)
    string public propertyName;
    address public immutable propertyOwner; // receives the retained shares

    uint256 public immutable totalShares;   // fixed forever = totalSupply()
    uint256 public immutable sharesForSale; // offered to investors
    uint256 public pricePerShareWei;        // price of 1 share in wei
    uint256 public sharesSold;              // shares bought through buyShares()

    event SharesPurchased(address indexed buyer, uint256 amount, uint256 priceWei, uint256 totalPaid);
    event PriceUpdated(uint256 oldPriceWei, uint256 newPriceWei);
    event FundsWithdrawn(address indexed to, uint256 amount);

    constructor(
        string memory _name,
        string memory _symbol,
        string memory _propertyId,
        string memory _propertyName,
        uint256 _totalShares,
        uint256 _sharesForSale,
        uint256 _pricePerShareWei,
        address _propertyOwner,
        address _registry
    ) ERC20(_name, _symbol) Ownable(msg.sender) {
        require(_totalShares > 0, "Total shares must be greater than zero");
        require(_sharesForSale > 0, "Shares for sale must be greater than zero");
        require(_sharesForSale <= _totalShares, "Shares for sale exceed total shares");
        require(_pricePerShareWei > 0, "Price must be greater than zero");
        require(_registry != address(0), "Registry address required");
        require(
            _sharesForSale == _totalShares || _propertyOwner != address(0),
            "Owner wallet required for retained shares"
        );

        registry = IInvestorRegistry(_registry);
        propertyId = _propertyId;
        propertyName = _propertyName;
        propertyOwner = _propertyOwner;
        totalShares = _totalShares;
        sharesForSale = _sharesForSale;
        pricePerShareWei = _pricePerShareWei;

        // Fractional issuance (each mint emits a Transfer event from address(0))
        uint256 retained = _totalShares - _sharesForSale;
        if (retained > 0) {
            _mint(_propertyOwner, retained);
        }
        _mint(address(this), _sharesForSale);
    }

    /// 1 token = 1 whole share, so no decimal places
    function decimals() public pure override returns (uint8) {
        return 0;
    }

    // ─── Views ────────────────────────────────────────────

    /// Shares still available to buy (held by this contract)
    function availableShares() public view returns (uint256) {
        return balanceOf(address(this));
    }

    /// Ownership of a wallet in basis points (10000 = 100%, 250 = 2.5%)
    function ownershipBasisPoints(address wallet) external view returns (uint256) {
        return (balanceOf(wallet) * 10000) / totalShares;
    }

    /// Everything the web app needs in one call
    function getPropertyInfo()
        external
        view
        returns (
            uint256 _totalShares,
            uint256 _sharesForSale,
            uint256 _sharesSold,
            uint256 _availableShares,
            uint256 _pricePerShareWei,
            address _propertyOwner,
            bool _paused
        )
    {
        return (
            totalShares,
            sharesForSale,
            sharesSold,
            availableShares(),
            pricePerShareWei,
            propertyOwner,
            paused()
        );
    }

    // ─── Investment ───────────────────────────────────────

    /// Buy shares at the fixed price. Send exactly amount * pricePerShareWei.
    function buyShares(uint256 amount) external payable nonReentrant whenNotPaused {
        require(amount > 0, "Amount must be greater than zero");
        require(registry.isEligible(msg.sender), "Wallet is not verified");
        require(amount <= availableShares(), "Not enough shares available");

        uint256 cost = amount * pricePerShareWei;
        require(msg.value == cost, "Incorrect ETH amount");

        sharesSold += amount;
        _transfer(address(this), msg.sender, amount);

        emit SharesPurchased(msg.sender, amount, pricePerShareWei, cost);
    }

    // ─── Admin (platform wallet) ──────────────────────────

    function setPricePerShare(uint256 newPriceWei) external onlyOwner {
        require(newPriceWei > 0, "Price must be greater than zero");
        emit PriceUpdated(pricePerShareWei, newPriceWei);
        pricePerShareWei = newPriceWei;
    }

    /// Sends the collected test-network ETH to the given address
    function withdrawFunds(address payable to) external onlyOwner nonReentrant {
        require(to != address(0), "Invalid address");
        uint256 amount = address(this).balance;
        require(amount > 0, "No funds to withdraw");
        (bool ok, ) = to.call{value: amount}("");
        require(ok, "Withdraw failed");
        emit FundsWithdrawn(to, amount);
    }

    /// Emergency stop: blocks purchases and transfers
    function pause() external onlyOwner {
        _pause();
    }

    function unpause() external onlyOwner {
        _unpause();
    }

    // ─── Transfer rules ───────────────────────────────────

    /// Runs on every mint and transfer (OpenZeppelin v5 hook)
    function _update(address from, address to, uint256 value) internal override {
        // Minting (from == 0) and sales out of this contract (checked in buyShares) skip these rules
        if (from != address(0) && from != address(this)) {
            _requireNotPaused();
            require(to != address(this), "Cannot send shares to the token contract");
            require(registry.isEligible(from), "Sender wallet is not verified");
            require(registry.isEligible(to), "Recipient wallet is not verified");
        }
        super._update(from, to, value);
    }
}
