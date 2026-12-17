# Cryptographic Foundations of Blockchain

Cryptography is the cornerstone of blockchain security, integrity, and identity. It is used to secure transactions, verify ownership, and structure historical state.

---

## 1. Cryptographic Hash Functions

A hash function takes an arbitrary-sized input and produces a fixed-size, deterministic output (the hash). In blockchain design, hash functions are used for block linking, transaction identification, and indexing state.

```
Input ("Alice pays Bob 1 BTC") ──► [ Hash Function (SHA-256) ] ──► e83c50...5a7b
```

### Essential Properties
For a hash function to be cryptographically secure in a blockchain environment, it must satisfy:

1.  **Pre-image Resistance (One-Way)**: Given a hash $H$, it is computationally infeasible to find the original input $x$ such that $\text{hash}(x) = H$.
2.  **Second Pre-image Resistance**: Given an input $x_1$, it is computationally infeasible to find another input $x_2$ such that $\text{hash}(x_1) = \text{hash}(x_2)$.
3.  **Collision Resistance**: It is computationally infeasible to find *any* two distinct inputs $x_1$ and $x_2$ such that $\text{hash}(x_1) = \text{hash}(x_2)$.
4.  **Avalanche Effect**: A tiny change in the input (e.g., changing one bit) results in a completely different hash output.
5.  **Deterministic**: The same input always produces the exact same hash.

### Common Hash Algorithms
*   **SHA-256**: Used in Bitcoin for block mining (double SHA-256) and address generation.
*   **Keccak-256**: Standardized as SHA-3, used in Ethereum for transaction hashes, state tries, and address generation.

---

## 2. Asymmetric Cryptography & Digital Signatures

Blockchains use public-key cryptography to manage ownership and authenticate transactions without a central authority.

```mermaid
flowchart TD
    subgraph Key Generation
        Priv[Private Key: Kept Secret] -->|Elliptic Curve Multi. secp256k1| Pub[Public Key: Shareable]
        Pub -->|Hashing & Truncation| Addr[Blockchain Address]
    end
```

### Elliptic Curve Cryptography (ECC)
Most major blockchains (Bitcoin, Ethereum) use the **secp256k1** elliptic curve. ECC provides the same security level as RSA but with much smaller key sizes (e.g., a 256-bit ECC key offers comparable security to a 3072-bit RSA key), saving critical block storage.

### Digital Signature Algorithm (ECDSA)
A digital signature proves that a transaction was created and authorized by the owner of the private key associated with a blockchain address.

```mermaid
flowchart LR
    subgraph Transaction Signing
        TX[Transaction Data] --> Sign[ECDSA Sign Engine]
        PrivKey[Private Key] --> Sign
        Sign --> Sig[Digital Signature R, S]
    end

    subgraph Verification
        TX_Recv[Received Transaction] --> Verify[ECDSA Verify Engine]
        Sig_Recv[Digital Signature] --> Verify
        PubKey[Public Key] --> Verify
        Verify --> Output{Valid / Invalid}
    end
```

*   **Signing**:
    $$\text{Signature} = \text{Sign}(TX_{data}, K_{private})$$
*   **Verification**:
    $$\text{Valid} = \text{Verify}(TX_{data}, \text{Signature}, K_{public})$$
    The verification engine outputs true or false, confirming the message has not been tampered with and was signed by the holder of $K_{private}$.

---

## 3. Merkle Trees

A Merkle Tree (binary hash tree) is a structure used to summarize and verify the integrity of a large set of data efficiently. 

```mermaid
graph TD
    Root[Merkle Root Hash 1234] --> H12[Hash 12]
    Root --> H34[Hash 34]
    
    H12 --> H1[Hash 1]
    H12 --> H2[Hash 2]
    
    H34 --> H3[Hash 3]
    H34 --> H4[Hash 4]
    
    H1 --> Tx1[Tx 1]
    H2 --> Tx2[Tx 2]
    H3 --> Tx3[Tx 3]
    H4 --> Tx4[Tx 4]
    
    style Root fill:#f96,stroke:#333,stroke-width:2px;
    style Tx3 fill:#bbf,stroke:#333;
```

### Merkle Tree Construction
1.  Individual transactions are hashed: $H_1 = \text{hash}(Tx_1)$, $H_2 = \text{hash}(Tx_2)$, etc.
2.  Adjacent hashes are concatenated and hashed together: $H_{12} = \text{hash}(H_1 \parallel H_2)$.
3.  This process is repeated recursively until there is only one hash at the top, the **Merkle Root**.
4.  If there is an odd number of transactions, the last transaction is duplicated to create an even pair.

### Merkle Proofs and SPV
A Merkle Root allows a node to verify if a transaction is included in a block using a **Merkle Proof** without downloading the entire block payload.
*   **Complexity**: To verify 1 transaction in a block of $N$ transactions, a node only needs $\log_2(N)$ hashes.
*   **Example**: To prove $Tx_3$ is in the block, the prover only needs to supply $Tx_3$, $H_4$, and $H_{12}$. The verifier computes:
    1.  $H_3 = \text{hash}(Tx_3)$
    2.  $H_{34} = \text{hash}(H_3 \parallel H_4)$
    3.  $\text{Calculated Root} = \text{hash}(H_{12} \parallel H_{34})$
    4.  Verify if $\text{Calculated Root} == \text{Merkle Root}$ in block header.

---

## 4. Merkle Patricia Tries (MPT)

While standard Merkle trees are great for static list validation, they are inefficient for dynamic state updates (like account balances changing constantly). Ethereum uses a **Merkle Patricia Trie** to store states, transactions, and receipts.

An MPT combines a Radix Trie (prefix tree) with a Merkle Tree, allowing for fast insertion, deletion, and lookup ($O(\log N)$) while maintaining a verifiable cryptographic root.

```
                      [ Root Node ]
                     /             \
             Path: "a"             Path: "b"
                   /                 \
         [ Branch Node ]         [ Leaf Node ] -> Value: 10 ETH
          /           \
     Path: "1"      Path: "2"
       /                 \
[ Leaf Node ]       [ Leaf Node ]
Value: 1.5 ETH      Value: 5.0 ETH
```

### Nodes in an Ethereum Trie
1.  **Null Node**: An empty string.
2.  **Branch Node**: A 17-item node (16 hex characters `0-f` + 1 value field) used to route based on path nibbles.
3.  **Extension Node**: A key-value node where the key is a shared prefix (optimizes paths with single children to prevent deep empty structures).
4.  **Leaf Node**: A key-value node representing the end of a path containing the actual data (e.g., serialized account state).

> [!TIP]
> Ethereum maintains three distinct Merkle Patricia Tries whose roots are stored in every block header:
> *   **State Root**: Map of `ethereum_address -> account_state` (balance, nonce, storage root, code hash).
> *   **Transactions Root**: Map of `transaction_index -> transaction_payload`.
> *   **Receipts Root**: Map of `transaction_index -> transaction_receipt` (gas used, logs, status).
