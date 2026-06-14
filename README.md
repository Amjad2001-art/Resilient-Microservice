# Resilient Microservice Heartbeat Monitor

React/Vite Distributed Systems demo for an active microservice heartbeat and probing monitor. The app simulates rhythmic heartbeat polling across multi-region clusters and detects timeout failures with automatic retry loops.

## Implemented Requirements

- Active periodic heartbeat loop every 1500ms.
- Premium beating heart visual that represents active synchronization.
- Background ping-pong probing requests across four remote cluster nodes.
- Real-time display of node responses, round-trip times, retry counters, missed beats, uptime, and throughput.
- Adaptive timeout window slider to prevent false alarms on high-latency channels.
- Artificial timeout simulation for Server-B with a 4000ms network drop.
- Graceful state transitions between Healthy, Degraded, and Dead.
- High-visibility warning banner when nodes degrade or die.
- Automatic reconnection retry attempts on the next heartbeat loop.
- Traffic burst simulation that increases ping-pong overhead and response latency.

## Run Locally

After cloning the repository, open PowerShell inside the project folder and run:

```powershell
npm install
```

Start the development server:

```powershell
npm.cmd run dev
```

Open the URL printed by Vite, usually:

```text
http://127.0.0.1:5174
```

## Build Check

```powershell
npm.cmd run build
```

## Demo Walkthrough

1. Open the app and keep the loop running.
2. Watch the beating heart and the cycle number update every 1500ms.
3. Click `Run Probe Now` to manually trigger a ping-pong probe cycle.
4. Watch node cards update Last response, Last seen, Missed beats, Retry attempts, Throughput, and Uptime.
5. Click `Drop Server-B 4000ms` to simulate a timeout window miss.
6. Observe Server-B transition to Degraded or Dead, the warning banner, and retry counters.
7. Increase the adaptive timeout slider to 4000ms or higher to show how a high-latency channel can avoid false alarms.
8. Click `Traffic Burst` to increase ping-pong overhead and see response latency rise.
9. Use `Reset Lab` to return to the initial healthy state.


