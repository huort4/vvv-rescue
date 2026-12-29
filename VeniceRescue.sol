// SPDX-License-Identifier: MIT
pragma solidity >=0.8.20;

interface IERC20 {
    function balanceOf(address account) external view returns (uint256);
    function transfer(address to, uint256 amount) external returns (bool);
}

/// @notice Delegation implementation for a compromised EOA.
/// @dev The contract is installed as the EOA's EIP-7702 delegation. Functions
/// execute in the EOA's context (address(this) is the EOA), and only the
/// hardcoded receiver can trigger them. All VVV is forwarded to the receiver.
contract VeniceRescue {
    address public immutable receiver;

    address internal constant STAKING =
        0x321b7ff75154472B18EDb199033fF4D116F340Ff;
    address internal constant VVV =
        0xacfE6019Ed1A7Dc6f7B508C02d1b04ec88cC21bf;

    constructor(address receiver_) {
        require(receiver_ != address(0), "receiver zero");
        receiver = receiver_;
    }

    modifier onlyReceiver() {
        require(msg.sender == receiver, "only receiver");
        _;
    }

    /// @notice Claims pending VVV rewards and forwards all VVV to receiver.
    function claim() external onlyReceiver {
        (bool ok, bytes memory ret) = STAKING.call(
            abi.encodeWithSignature("claim()")
        );
        if (!ok) {
            assembly {
                revert(add(ret, 32), mload(ret))
            }
        }
        _sweepVVV();
    }

    /// @notice Starts the 7-day cooldown for the full unlocked sVVV balance.
    function initiate() external onlyReceiver {
        uint256 sVVVBalance = IERC20(STAKING).balanceOf(address(this));
        (bool ok, bytes memory ret) = STAKING.call(
            abi.encodeWithSignature("initiateUnstake(uint256)", sVVVBalance)
        );
        if (!ok) {
            assembly {
                revert(add(ret, 32), mload(ret))
            }
        }
        _sweepVVV();
    }

    /// @notice Finalizes the cooldown and forwards all VVV to receiver.
    function finalize() external onlyReceiver {
        (bool ok, bytes memory ret) = STAKING.call(
            abi.encodeWithSignature("finalizeUnstake()")
        );
        if (!ok) {
            assembly {
                revert(add(ret, 32), mload(ret))
            }
        }
        _sweepVVV();
    }

    /// @notice Sweeps any VVV held by the EOA to receiver.
    function sweep() external onlyReceiver {
        _sweepVVV();
    }

    function _sweepVVV() internal {
        uint256 balance = IERC20(VVV).balanceOf(address(this));
        if (balance > 0) {
            require(IERC20(VVV).transfer(receiver, balance), "transfer failed");
        }
    }
}
