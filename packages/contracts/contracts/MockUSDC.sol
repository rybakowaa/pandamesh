// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/// @title MockUSDC
/// @notice Test-only six-decimal ERC-20 used by PandaMesh escrow flows.
/// @dev This contract is deliberately mintable and must never be presented as real USDC.
contract MockUSDC is ERC20, Ownable {
    uint8 private constant USDC_DECIMALS = 6;

    constructor(address initialOwner, uint256 initialSupply)
        ERC20("PandaMesh Mock USDC", "mUSDC")
        Ownable(initialOwner)
    {
        _mint(initialOwner, initialSupply);
    }

    function decimals() public pure override returns (uint8) {
        return USDC_DECIMALS;
    }

    function mint(address recipient, uint256 amount) external onlyOwner {
        _mint(recipient, amount);
    }
}
