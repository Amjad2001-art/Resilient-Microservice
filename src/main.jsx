import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';

const HEARTBEAT_INTERVAL = 1500;
const DEFAULT_TIMEOUT = 2200;

const initialNodes = [
  { id: 'Server-A', region: 'EU-Central', role: 'Auth API', baseLatency: 118, jitter: 42, status: 'healthy', lastRtt: 0, lastSeen: 'waiting', misses: 0, retries: 0, uptime: 100, throughput: 320, forcedDelay: 0, inflight: false },
  { id: 'Server-B', region: 'US-East', role: 'Payments API', baseLatency: 154, jitter: 50, status: 'healthy', lastRtt: 0, lastSeen: 'waiting', misses: 0, retries: 0, uptime: 100, throughput: 285, forcedDelay: 0, inflight: false },
  { id: 'Server-C', region: 'AP-South', role: 'Ledger Sync', baseLatency: 236, jitter: 90, status: 'healthy', lastRtt: 0, lastSeen: 'waiting', misses: 0, retries: 0, uptime: 99, throughput: 210, forcedDelay: 0, inflight: false },
  { id: 'Server-D', region: 'US-West', role: 'Notification Worker', baseLatency: 92, jitter: 35, status: 'healthy', lastRtt: 0, lastSeen: 'waiting', misses: 0, retries: 0, uptime: 100, throughput: 245, forcedDelay: 0, inflight: false }
];

function nowLabel() {
  return new Date().toLocaleTimeString();
}

function randomDelay(node, pressure) {
  const jitter = Math.round(Math.random() * node.jitter);
  const pressurePenalty = Math.round(pressure * (node.id === 'Server-C' ? 4.2 : 2.4));
  return node.forcedDelay || node.baseLatency + jitter + pressurePenalty;
}

function stateFromMisses(misses) {
  if (misses >= 2) return 'dead';
  if (misses === 1) return 'degraded';
  return 'healthy';
}

function App() {
  const [nodes, setNodes] = useState(initialNodes);
  const [running, setRunning] = useState(true);
  const [timeoutMs, setTimeoutMs] = useState(DEFAULT_TIMEOUT);
  const [trafficPressure, setTrafficPressure] = useState(0);
  const [tick, setTick] = useState(0);
  const [logs, setLogs] = useState([]);
  const [lastCycle, setLastCycle] = useState([]);
  const timersRef = useRef([]);

  const summary = useMemo(() => {
    const healthy = nodes.filter((node) => node.status === 'healthy').length;
    const degraded = nodes.filter((node) => node.status === 'degraded').length;
    const dead = nodes.filter((node) => node.status === 'dead').length;
    const avgRtt = Math.round(nodes.reduce((sum, node) => sum + (node.lastRtt || node.baseLatency), 0) / nodes.length);
    return { healthy, degraded, dead, avgRtt };
  }, [nodes]);

  function pushLog(level, message) {
    setLogs((current) => [{ id: crypto.randomUUID(), time: nowLabel(), level, message }, ...current].slice(0, 16));
  }

  function clearTimers() {
    timersRef.current.forEach((timer) => window.clearTimeout(timer));
    timersRef.current = [];
  }

  function runHeartbeatCycle(source = 'loop') {
    const cycleId = Date.now();
    setTick((value) => value + 1);
    setLastCycle([]);

    setNodes((current) => current.map((node) => ({ ...node, inflight: true })));

    nodes.forEach((nodeSnapshot) => {
      const delay = randomDelay(nodeSnapshot, trafficPressure);
      const requestId = `${cycleId}-${nodeSnapshot.id}`;

      setLastCycle((current) => [...current, { requestId, nodeId: nodeSnapshot.id, delay, result: 'ping sent' }]);

      const timeoutTimer = window.setTimeout(() => {
        setNodes((current) => current.map((node) => {
          if (node.id !== nodeSnapshot.id || !node.inflight) return node;
          const misses = node.misses + 1;
          return {
            ...node,
            status: stateFromMisses(misses),
            misses,
            retries: node.retries + 1,
            uptime: Math.max(0, node.uptime - 6),
            inflight: false
          };
        }));
        setLastCycle((current) => current.map((entry) => entry.requestId === requestId ? { ...entry, result: `timeout after ${timeoutMs}ms` } : entry));
        pushLog('warn', `${nodeSnapshot.id} missed timeout window (${timeoutMs}ms). Automatic retry scheduled on next heartbeat.`);
      }, timeoutMs);

      const responseTimer = window.setTimeout(() => {
        window.clearTimeout(timeoutTimer);
        const late = delay > timeoutMs;
        setNodes((current) => current.map((node) => {
          if (node.id !== nodeSnapshot.id) return node;
          if (late && node.status === 'dead') {
            return { ...node, lastRtt: delay, lastSeen: `late ${nowLabel()}`, inflight: false, forcedDelay: Math.max(0, node.forcedDelay - 1200) };
          }
          return {
            ...node,
            status: delay > timeoutMs * 0.75 ? 'degraded' : 'healthy',
            lastRtt: delay,
            lastSeen: nowLabel(),
            misses: late ? node.misses : 0,
            uptime: Math.min(100, node.uptime + 2),
            throughput: Math.max(40, Math.round(node.throughput + (late ? -24 : 10) - trafficPressure * 0.8)),
            forcedDelay: Math.max(0, node.forcedDelay - 1200),
            inflight: false
          };
        }));
        setLastCycle((current) => current.map((entry) => entry.requestId === requestId ? { ...entry, result: late ? `late pong ${delay}ms` : `pong ${delay}ms` } : entry));
        pushLog(late ? 'warn' : 'ok', `${nodeSnapshot.id} ${late ? 'late response' : 'acknowledged'} in ${delay}ms from ${nodeSnapshot.region}.`);
      }, delay);

      timersRef.current.push(timeoutTimer, responseTimer);
    });

    if (source === 'manual') pushLog('info', 'Manual heartbeat probe cycle triggered across all clusters.');
  }

  function triggerServerBDrop() {
    setNodes((current) => current.map((node) => node.id === 'Server-B' ? { ...node, forcedDelay: 4000, status: 'degraded' } : node));
    pushLog('warn', 'Server-B simulated network drop enabled: next ping-pong response will delay 4000ms.');
  }

  function triggerBurst() {
    setTrafficPressure((value) => Math.min(90, value + 18));
    pushLog('info', 'Traffic burst pressure increased; ping-pong overhead and response latency will rise.');
  }

  function resetLab() {
    clearTimers();
    setNodes(initialNodes);
    setTrafficPressure(0);
    setTick(0);
    setLogs([]);
    setLastCycle([]);
    setRunning(true);
    setTimeoutMs(DEFAULT_TIMEOUT);
  }

  useEffect(() => {
    if (!running) return undefined;
    const interval = window.setInterval(() => runHeartbeatCycle('loop'), HEARTBEAT_INTERVAL);
    return () => window.clearInterval(interval);
  }, [running, timeoutMs, trafficPressure, nodes]);

  useEffect(() => () => clearTimers(), []);

  return (
    <main className="shell">
      <section className="hero">
        <div>
          <p className="eyebrow">Microservice Heartbeat Signal</p>
          <h1>Resilient Microservice Heartbeat & Probing Monitor</h1>
          <p className="intro">Active ping-pong probing across multi-region clusters with 1500ms heartbeat cadence, adaptive timeout windows, automatic retries, and visible failure detection.</p>
        </div>
        <div className={`heart-console ${running ? 'running' : ''}`}>
          <div className="heart" aria-label="beating heartbeat icon" />
          <span>Heartbeat every</span>
          <strong>{HEARTBEAT_INTERVAL}ms</strong>
          <small>Cycle #{tick} | timeout window {timeoutMs}ms</small>
        </div>
      </section>

      {(summary.degraded > 0 || summary.dead > 0) && (
        <section className="banner">
          <strong>High visibility warning</strong>
          <span>{summary.degraded} degraded node(s), {summary.dead} dead node(s). Retry loop is active.</span>
        </section>
      )}

      <section className="controls panel">
        <div className="control-group">
          <label>Adaptive timeout window <strong>{timeoutMs}ms</strong></label>
          <input type="range" min="1200" max="5000" step="100" value={timeoutMs} onChange={(event) => setTimeoutMs(Number(event.target.value))} />
        </div>
        <div className="control-group">
          <label>Traffic burst pressure <strong>{trafficPressure}%</strong></label>
          <input type="range" min="0" max="90" step="5" value={trafficPressure} onChange={(event) => setTrafficPressure(Number(event.target.value))} />
        </div>
        <div className="button-row">
          <button className={running ? 'primary' : ''} onClick={() => setRunning((value) => !value)}>{running ? 'Pause Loop' : 'Resume Loop'}</button>
          <button onClick={() => runHeartbeatCycle('manual')}>Run Probe Now</button>
          <button onClick={triggerServerBDrop}>Drop Server-B 4000ms</button>
          <button onClick={triggerBurst}>Traffic Burst</button>
          <button onClick={resetLab}>Reset Lab</button>
        </div>
      </section>

      <section className="summary-grid">
        <Metric label="Healthy" value={summary.healthy} suffix="/4" />
        <Metric label="Degraded" value={summary.degraded} suffix="" />
        <Metric label="Dead" value={summary.dead} suffix="" />
        <Metric label="Average RTT" value={summary.avgRtt} suffix="ms" />
      </section>

      <section className="node-grid">
        {nodes.map((node) => (
          <article className={`node-card ${node.status}`} key={node.id}>
            <div className="node-head">
              <div>
                <h2>{node.id}</h2>
                <p>{node.region} | {node.role}</p>
              </div>
              <span>{node.status.toUpperCase()}</span>
            </div>
            <div className="route-line"><i style={{ width: `${Math.min(100, (node.lastRtt || node.baseLatency) / 42)}%` }} /></div>
            <div className="node-metrics">
              <Row label="Last response" value={node.lastRtt ? `${node.lastRtt}ms` : 'waiting'} />
              <Row label="Last seen" value={node.lastSeen} />
              <Row label="Missed beats" value={node.misses} />
              <Row label="Retry attempts" value={node.retries} />
              <Row label="Throughput" value={`${node.throughput} req/min`} />
              <Row label="Uptime" value={`${node.uptime}%`} />
            </div>
            <div className="probe-status">{node.inflight ? 'Ping in flight' : 'Awaiting next cycle'}</div>
          </article>
        ))}
      </section>

      <section className="split-grid">
        <div className="panel">
          <h2>Last Ping-Pong Cycle</h2>
          <div className="cycle-list">
            {lastCycle.length === 0 && <p>No cycle yet. Wait for the loop or click Run Probe Now.</p>}
            {lastCycle.map((entry) => (
              <div key={entry.requestId}>
                <strong>{entry.nodeId}</strong>
                <span>{entry.result}</span>
                <small>simulated delay {entry.delay}ms</small>
              </div>
            ))}
          </div>
        </div>
        <div className="panel">
          <h2>Heartbeat Event Log</h2>
          <div className="log-list">
            {logs.length === 0 && <p>No events yet.</p>}
            {logs.map((log) => (
              <div className={`log ${log.level}`} key={log.id}>
                <b>{log.time} | {log.level.toUpperCase()}</b>
                <span>{log.message}</span>
              </div>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}

function Metric({ label, value, suffix }) {
  return (
    <div className="metric panel">
      <span>{label}</span>
      <strong>{value}{suffix}</strong>
    </div>
  );
}

function Row({ label, value }) {
  return (
    <div className="row">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
