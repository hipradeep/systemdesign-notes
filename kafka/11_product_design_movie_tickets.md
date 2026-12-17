# Product Design: Movie Ticket Booking System (Ticketmaster / BookMyShow)

A movie ticket booking system must handle massive surges in traffic during blockbusters (flash-sale conditions) without allowing double-booking of the same seat. This product design details a reactive seat-booking pipeline using Apache Kafka.

---

## 1. System Requirements

### Functional Requirements
1.  **Select Showtime & Seat:** Customers view theater layouts and select seats.
2.  **Temporary Seat Hold:** Hold selected seats temporarily (e.g., for 10 minutes) during checkout.
3.  **Ticket Purchase:** Book the seats permanently upon successful payment confirmation.
4.  **Hold Timeout Release:** Automatically release the seats back to the available pool if checkout is not completed within the timeout window or if payment fails.

### Non-Functional Requirements
*   **Absolute Concurrency Safety:** Zero double-bookings of the same seat under any circumstance.
*   **Flash-Sale Resilience:** Scale gracefully when millions of users attempt to purchase tickets at the same show release hour.
*   **Low Latency Feedback:** Instantly inform users if their seat hold request succeeded or if the seat was already taken by someone else.

---

## 2. Seat Lifecycle State Machine

Each seat in a specific showtime travels through the following states:

```mermaid
stateDiagram-v2
    [*] --> AVAILABLE : Showtime Created
    AVAILABLE --> HELD : SeatHoldRequested (Succeeded)
    HELD --> BOOKED : PaymentSuccess (Permanently Booked)
    HELD --> AVAILABLE : HoldExpired / PaymentFailed (Compensating Release)
    BOOKED --> AVAILABLE : Refund / TicketCancelled
```

---

## 3. Concurrency Control: Preventing Double-Booking

To prevent two users from booking the same seat simultaneously, the system uses **partition-key sequencing**:

*   **Partition Key Formulation:** Every event in the booking pipeline uses a composite key: `showtimeId:hallId:seatNumber` (e.g., `showtime-4091:hall-3:rowH-seat12`).
*   **Sequential Processing:** Routing all events with this composite key to the same partition guarantees they are processed in a strict sequential order by a single thread. 
*   **Result:** If User A and User B click the exact same seat at the exact same millisecond, their requests are queued sequentially in the partition. The stream processor processes User A's request first, updates the state in its KTable to `HELD`, and when User B's request is processed a millisecond later, it is rejected because the state is no longer `AVAILABLE`.

---

## 4. Architecture & Step-by-Step Event Flow

```mermaid
sequenceDiagram
    autonumber
    actor Customer
    participant BookingSvc as Booking Service
    participant Streams as Kafka Streams Processor
    participant PaySvc as Payment Service
    participant K as Kafka Cluster

    Customer->>BookingSvc: 1. Select Seat H12 for Showtime 4091
    BookingSvc->>K: 2. Publish: "seat-hold-requested" (Key: show-4091:H12)
    
    Note over Streams: Checks KTable Seat State Store
    alt Seat is AVAILABLE
        Streams->>Streams: Transition state to HELD
        Streams->>K: 3. Publish: "seat-held" (Key: show-4091:H12, UserID: 101)
        K-->>BookingSvc: 4. Notify Customer: "Seat Held! You have 10 mins to pay."
    else Seat is HELD / BOOKED
        Streams->>K: 3. Publish: "seat-hold-failed" (Key: show-4091:H12, UserID: 101)
        K-->>BookingSvc: 4. Notify Customer: "Seat taken, please select another."
    end
```

---

## 5. Handling Seat Hold Timeouts (10-Minute Expiry)

To ensure seats are not blocked forever by abandoned checkouts, the system must release them after 10 minutes.

### Timeout Architecture: Delay Topics and Punctuators

```mermaid
graph TD
    Streams[Streams Engine] -->|1. Emits Seat Held| HoldTopic[Topic: seat-held]
    HoldTopic -->|2. Enqueues with Timestamp| DelayTopic[Topic: seat-hold-timeouts]
    
    subgraph Timeout Processor [Scheduler Application]
        DelayTopic --> Read[Read & Check TTL]
        Read -->|Current Time - Held Time > 10m| Release[3. Emit Seat Timeout Release]
    end
    
    Release -->|4. Publish| ReleaseTopic[Topic: seat-release-command]
    ReleaseTopic --> Streams
```

### Implementing Timeouts in Kafka Streams:
1.  **Punctuation API:** Kafka Streams applications can schedule a **Punctuator** to run at regular intervals (e.g., every 10 seconds).
2.  **Iterating State Store:** The punctuator iterates through the RocksDB state store of active holds.
3.  **Triggering Expiry:** For any seat record where the current timestamp exceeds the creation timestamp by $> 10$ minutes, the punctuator:
    *   Transition the seat state back to `AVAILABLE`.
    *   Publishes a `seat-expired` event.
    *   Sends a notification to the front-end to cancel the user's payment checkout session.
