# Smart Contracts & Virtual Machines (EVM)

Smart contracts are self-executing programs stored on the blockchain that run automatically when predetermined conditions are met. The runtime environment (Virtual Machine) guarantees deterministic execution across all nodes.

---

## 1. EVM Architecture: Stack, Memory, Storage

The Ethereum Virtual Machine (EVM) is a stack-based, quasi-Turing complete runtime environment. Determinism is critical: given the same state and transaction input, every node in the network must calculate the exact same output state.

```mermaid
graph TD
    classDef memory fill:#bbf,stroke:#333;
    classDef stack fill:#f9f,stroke:#333;
    classDef storage fill:#f96,stroke:#333;
    
    subgraph EVM Runtime Environment
        Code[Calldata & Code ROM] -->|Instructions| CPU[Execution Engine / ALU]
        CPU <--> Stack("Stack: 1024 elements x 256-bit"):::stack
        CPU <--> Memory("Memory: Volatile Byte-Array"):::memory
    end
    
    CPU <--> Storage[("Contract Storage: Key-Value 256-bit to 256-bit")]:::storage
    
    style CPU fill:#dfd,stroke:#333,stroke-width:2px;
```

### Key Data Areas
*   **Stack**: LIFO stack of 1024 elements, each 256 bits (32 bytes) wide. Most EVM operations (like addition, comparison) consume and push values to the stack.
*   **Memory**: A linear, volatile byte-array that is cleared between message calls. Memory is expanded dynamically, and its gas cost scales quadratically with size (to discourage abuse).
*   **Storage**: A persistent, key-value store mapping 256-bit keys to 256-bit values. Storage is read and written using `SLOAD` and `SSTORE` opcodes. This data is written to disk (state trie) and is extremely expensive to modify.
*   **Calldata**: Read-only, volatile input arguments sent with a transaction (e.g., function arguments).

---

## 2. Gas Mechanics & Fee Markets (EIP-1559)

To prevent infinite loops (like `while(true)`) and Resource Exhaustion attacks, every transaction must purchase execution resources in the form of **Gas**.

### Execution Pricing
Each opcode has a fixed gas cost based on its computational/storage impact:
*   `ADD`: 3 gas.
*   `SLOAD` (Cold storage): 2100 gas.
*   `SSTORE` (Writing new value): Up to 20,000 gas.

### The EIP-1559 Fee Structure
Since Ethereum's London upgrade, transaction fees are calculated as:

$$\text{Total Fee} = \text{Gas Used} \times (\text{Base Fee} + \text{Priority Fee})$$

*   **Base Fee**: Automatically determined by block demand (burnt, not paid to validators). If blocks are over 50% full, the base fee increases; if under 50%, it decreases.
*   **Priority Fee**: A tip paid directly to validators to incentivize inclusion during congestion.
*   **Gas Limit**: The maximum gas a user is willing to spend. Unused gas is refunded. If the limit is exceeded mid-execution, all state changes are rolled back, and the sender is *not* refunded for the gas consumed.

---

## 3. Smart Contract Security & Vulnerabilities

Smart contracts manage financial capital directly. Code bugs often lead to catastrophic hacks.

### Reentrancy Attacks
A reentrancy attack occurs when a vulnerable contract sends funds to an untrusted contract *before* updating its state balance. The attacker contract's fallback function re-enters the vulnerable contract, calling the withdrawal function repeatedly until the contract's balance is drained.

```mermaid
sequenceDiagram
    autonumber
    participant Attacker as Attacker Contract
    participant Victim as Victim Contract (Vulnerable)

    Attacker->>Victim: withdraw(10 ETH)
    Note over Victim: Read balance: 10 ETH
    Victim->>Attacker: send(10 ETH)
    Note over Attacker: Receive funds. Call fallback()
    Attacker->>Victim: "withdraw(10 ETH) [Re-entered!]"
    Note over Victim: Read balance (still 10 ETH, not updated yet)
    Victim->>Attacker: send(10 ETH)
    Note over Attacker: Receive funds again.
    Victim->>Victim: Update balance = 0 ETH (Too late!)
```

#### Vulnerable Code (Solidity)
```solidity
// VULNERABLE
function withdrawBalance() public {
    uint amount = userBalances[msg.sender];
    (bool success, ) = msg.sender.call{value: amount}(""); // External call
    require(success);
    userBalances[msg.sender] = 0; // State update after external call
}
```

#### Secure Code (Checks-Effects-Interactions Pattern)
```solidity
// SECURE
function withdrawBalance() public {
    uint amount = userBalances[msg.sender];
    userBalances[msg.sender] = 0; // 1. Effect (State update first)
    (bool success, ) = msg.sender.call{value: amount}(""); // 2. Interaction
    require(success);
}
```

### Integer Underflow & Overflow
*   **Problem**: In Solidity versions $< 0.8.0$, adding 1 to a `uint8` variable with value 255 wrapped around to 0. Similarly, subtracting 1 from 0 resulted in 255.
*   **Mitigation**: Use `SafeMath` library, or upgrade to Solidity $\ge 0.8.0$ where checks are built-in and revert on overflow.

### Flash Loan Attacks
A flash loan allows an actor to borrow millions in capital with zero collateral, provided the funds are returned within the same atomic transaction.
*   **Attack Vector**: Attacker borrows a huge flash loan, dumps it on a decentralized exchange (DEX) to manipulate an asset's spot price, exploits a smart contract that uses that DEX as an oracle to price collateral, and returns the loan while pocketing the difference.
*   **Mitigation**: Use decentralized price oracles (like Chainlink) that aggregate data across multiple exchanges, or use Time-Weighted Average Prices (TWAP).
