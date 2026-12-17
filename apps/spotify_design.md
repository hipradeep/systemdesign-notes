# System Design: Designing Spotify

A high-level system design overview for a music streaming platform like Spotify, covering functional requirements, storage strategies for audio streaming, and key microservices like Search and Recommendation.

---

## 📊 1. Scale & Ballpark Figures
*   **Monthly Active Users (MAU):** ~675 Million.
*   **Upload Frequency:** ~49,000 new songs per day.
*   **Catalog Size:** Over 100 million tracks (as of 2022).
*   **Data Profile:** Read-heavy system with massive storage & bandwidth requirements.

---

## 🚀 2. System Requirements

### 🔹 Functional Requirements
1.  **Search:** Search music, playlists, and artists.
2.  **Streaming:** Play, Pause, Skip, and **Seek** (timestamp jumping).
3.  **Social/User Ops:** Like/Share songs, Create playlists, Follow artists.
4.  **Recommendations:** Personalized feeds based on user interest & interaction history.
5.  **Profile Management:** Artist uploads (creators) and Subscription tiers (Free vs Premium).

### 🔹 Non-Functional Requirements
*   **Low Latency (Critical):** Song buffering should feel near-instantaneous.
*   **High Availability:** target **99.99%** uptime.
*   **Scalability:** Horizontally scale to handle spikes in traffic (e.g., new album releases).

---

## 🧩 3. Microservices Architecture
The platform is broken down into modular services:
*   **Profile Service:** Manages user subscriptions and artist dashboards.
*   **Search Service:** Orchestrates fuzzy-search items.
*   **Streaming Service:** Fetches audio files and serves player controls.
*   **Recommendation Service:** Powers feeds and autoplay lists.
*   **User Ops Service:** Manages playlist creations & social graphs.

---

## 📂 4. Audio Storage Strategy (Streaming Service)

### ❌ Option A: Standard File System
*   **Drawbacks:**
    *   **Limited scaling:** Disk space hits ceilings fast.
    *   **Durability risk:** Server/disk crashes lose manual data (maintenance is a nightmare).
    *   **High Latency:** Fetching across global regions without edge caches slows stream.

### ✅ Option B: Blob Storage (e.g., AWS S3) – *Winner*
*   **Advantages:**
    *   Scales to **billions of binary files** securely.
    *   High Durability via automated replication (multi-region support).
    *   **CDN Integration Capability:** Sits nicely behind content delivery networks edge nodes for speed.
    *   **Versioning Support:** Native support to keep multiples of full audio.

---

## 🎧 5. Audio Streaming Techniques

### 🐌 1. Brute Force (Sequential Download)
*   **Flow:** Client forms MultiPart POST -> Backend passes to S3 -> Backend serves full temporary signed URL.
*   **Issue:** **Cannot Seek**. You can only play strictly what is already buffered in sequence, locking users out of jumping around.

### 📐 2. Range Requests
*   **Flow:** Uses the HTTP `Range` Header fetching specific Byte Ranges only (`Pull what you need`).
*   **Advantages:** Solves the **Seek** jump. Standard HTTP supports Byte offsets fully.
*   **Issue:** Stiff quality rigid setup. Single bitrate files fails safely on edge/spotty connections (0.5kbps freezes playback).

### 🏆 3. Adaptive Bitrate Streaming (ABS) – *The Modern standard*
Allows content to switch feeds seamlessly if users jump environments (Wi-Fi to 3G).

#### **🧩 Upload Flow:**
1.  **Transcode with ffmpeg:** Backend creates 3 Bitrates (e.g., `96kbps` Standard, `160kbps` Normal, `320kbps` Premium .AAC).
2.  **Segmented Audios:** File splits into 5 or 6-second fragments (.aac binary chunks).
3.  **Create Manifest File (.m3u8):** A descriptive playlist map listing segment references for each stream node index.
4.  **S3 Push:** All segments + manifests are saved to Blob storage linked into a globally synced CDN node.

#### **🧩 Fetch Flow Flow:**
1.  Client GET request sends token back for track ID to DB mapping.
2.  Gets manifest map referencing bitstreams node lists.
3.  **Client controls selection Adaptive feed:** Standard account on 3G triggers `96kbps` buffer requests. High Premium user on Wi-Fi requests `320kbps` batches buffer queues.

---

## 🕹️ 6. Player Control Dynamics (Play, Pause, Skip, Seek)

Controls take place on the Local Browser or App **Audio Player Buffer engine**:

*   **⏸️ Pause:** Player halts background chunk downloads, holds memory cache stable.
*   **⏭️ Skip:** Flushes the memory segment cache instantly and re-queries track Manifests list.
*   **▶️ Play:** Queries forward queue pipeline batching 6-7 segments to memory cache buffer stack ready loop.
*   **⏩ Seek (Jump):** Player calculates needed block on Manifest indices:
    *   *Formula:* `(Target Timestamp Sec) / (Segment Size sec) = Target Segment`
    *   *Example:* Seeking to 2m 30s (`150 seconds`) / Segment batching of `6s` = requests index number `25` (`segment_025.aac`).

---

## 🔍 7. Core Microservices Details

### 🛠️ Search Service
*   **Goal:** Songs, Artist tags, user Playlist lookups.
*   **Required Features:** Fuzzy String Matching (ignores minor typos) and Autocomplete strings.
*   **Tech Stack Tool:** **Elasticsearch Cluster**.

### 🤖 Recommendation Service
*   **Goal:** Recommends tracks from past interaction weights streams.
*   **Mechanism Pipeline Flow:**
    1.  **User Trigger hits search/streams node streams.**
    2.  Nodes publish weights indices queues metrics to a unified **Kafka Messaging Cluster** asynchronously.
    3.  **Recommendation system worker triggers:** Consumes Kafka records, aggregates node interactions metadata filters, returns predictive recommended maps.

---
