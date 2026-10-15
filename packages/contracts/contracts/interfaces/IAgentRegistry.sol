// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

interface IAgentRegistry {
    function getSettlementTerms(
        uint256 agentId,
        bytes32 capabilityHash
    ) external view returns (
        address payoutWallet,
        bytes32 profileHash,
        uint256 price,
        bool active,
        bool capabilityEnabled
    );

    function recordOutcome(
        uint256 agentId,
        bytes32 capabilityHash,
        bytes32 jobId,
        uint8 outcome,
        uint8 validatorScore,
        uint256 amount,
        bytes32 verdictHash
    ) external;
}
