// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

// ============================================================
// InvestorRegistry.sol: on-chain list of admin-verified wallets
// ============================================================
// The single TokenEstate admin verifies users in the web app.
// When a verified user links a MetaMask wallet, the backend
// (the platform wallet that owns this contract) marks that wallet
// as eligible here.
//
// Every PropertyToken contract checks this registry, so:
//   - only eligible wallets can buy shares
//   - tokens can only be transferred between eligible wallets
//
// One registry is shared by all properties, so verifying a user
// costs one transaction, not one per property.
// ============================================================

import "@openzeppelin/contracts/access/Ownable.sol";

contract InvestorRegistry is Ownable {
    mapping(address => bool) private _eligible;

    event EligibilityUpdated(address indexed wallet, bool eligible);

    constructor() Ownable(msg.sender) {}

    /// Marks one wallet as eligible (true) or not eligible (false)
    function setEligible(address wallet, bool eligible) external onlyOwner {
        require(wallet != address(0), "Invalid wallet");
        _eligible[wallet] = eligible;
        emit EligibilityUpdated(wallet, eligible);
    }

    /// Same as setEligible, for several wallets in one transaction
    function setEligibleBatch(address[] calldata wallets, bool eligible) external onlyOwner {
        for (uint256 i = 0; i < wallets.length; i++) {
            require(wallets[i] != address(0), "Invalid wallet");
            _eligible[wallets[i]] = eligible;
            emit EligibilityUpdated(wallets[i], eligible);
        }
    }

    function isEligible(address wallet) external view returns (bool) {
        return _eligible[wallet];
    }
}
