// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

// FYP-2 Final — helper contracts used ONLY by the security test suite
// (test/AccessControl.test.js). They are never deployed by the application and
// never referenced by scripts/deploy.js. They exist so the review can show how
// PropertyToken behaves against hostile counterparties rather than only
// against well-behaved test accounts.

interface IPropertyTokenForTests {
    function withdrawFunds(address payable to) external;
    function buyShares(uint256 amount) external payable;
    function transfer(address to, uint256 amount) external returns (bool);
}

/// A contract that cannot receive ETH: it has no receive() and no fallback().
/// Used to prove that withdrawFunds fails loudly instead of losing the money.
contract RejectingReceiver {
    // Deliberately empty.
}

/// Tries to re-enter withdrawFunds from inside the ETH transfer.
/// ReentrancyGuard must stop the second call; because the inner call reverts,
/// the low-level send fails and the whole withdrawal reverts with
/// "Withdraw failed" - the funds stay in the token contract.
contract ReentrantWithdrawer {
    IPropertyTokenForTests public target;
    uint256 public attempts;

    constructor(address _target) {
        target = IPropertyTokenForTests(_target);
    }

    function attack() external {
        target.withdrawFunds(payable(address(this)));
    }

    receive() external payable {
        attempts += 1;
        if (attempts < 2) {
            target.withdrawFunds(payable(address(this)));
        }
    }
}

/// A contract wallet that is not in the InvestorRegistry.
/// Used to show that the allowlist applies to contracts exactly as it does to
/// ordinary accounts - there is no "contracts are trusted" loophole.
contract UnverifiedContractWallet {
    function tryBuy(address token, uint256 amount) external payable {
        IPropertyTokenForTests(token).buyShares{value: msg.value}(amount);
    }

    function trySend(address token, address to, uint256 amount) external {
        IPropertyTokenForTests(token).transfer(to, amount);
    }
}
