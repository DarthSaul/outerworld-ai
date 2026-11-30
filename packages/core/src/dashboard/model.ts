import { lookFor } from "../characters.js";
import type { AgentConfig } from "../config/agent-config.js";
import type { StationConfig } from "../config/station-config.js";
import type { GlossaryKey } from "../glossary.js";
import { dispatchReach } from "../policy/dispatch.js";
import type { CrewActivityEntry } from "../run/crew-activity.js";
import type { RunState } from "../run/run-state.js";
import {
  branchTag,
  LANE_ARROWS_AT,
  type LanePoint,
  type LaneSegment,
  laneLabel,
  lanePointAlong,
  laneSegments,
  PAIRED_LANE_ARROWS_AT,
  PAIRED_LANE_TAG_AT,
  type Point,
  placeRooms,
  type Rect,
  routeBetween,
  tagPoint,
  treeRoute,
} from "./layout.js";
import {
  alertCount,
  type CrewDisplayStatus,
  crewDisplayStatus,
  type RunDisplayStatus,
  runDisplayStatus,
  sortRuns,
} from "./status.js";

/**
 * The station dashboard as one pure projection of runtime state (ADR-0013): rooms placed on the
 * map with their crew, grants and alerts; hallways routed between them with live traffic; the
 * roster; and the header counts. The ui renders this and nothing else, so everything on screen
 * traces back to the station config, the event log, or the run table.
 */

export interface DashboardRun {
  readonly id: string;
  readonly agentId: string;
  readonly sessionId: string;
  readonly state: RunState;
  readonly createdAt: string;
  readonly steps: number;
  readonly title: string;
  /** For a dispatched run: the agents above it in its chain, root first (ADR-0027). */
  readonly askedBy?: readonly string[];
}

export interface DashboardInput {
  readonly station: StationConfig;
  readonly agents: readonly { readonly id: string; readonly config: AgentConfig }[];
  /** Folded crew activity (GET /api/activity `crew`); absent means idle. */
  readonly activity: Readonly<Record<string, CrewActivityEntry>>;
  /** Recent runs, any order (GET /api/runs). */
  readonly runs: readonly DashboardRun[];
  /** Dispatches still running: who they went to, and who sent them (absent: the Overseer). */
  readonly dispatches: readonly {
    readonly workerAgentId: string;
    readonly leadAgentId?: string;
  }[];
  /** Runs in flight now (GET /api/activity `runs`): the TASKS LIVE count. */
  readonly activeRunCount: number;
  /** Memory proposals awaiting a decision, station-wide. */
  readonly pendingMemoryProposals: number;
}

export interface DashboardCrew {
  readonly id: string;
  readonly name: string;
  readonly roomId: string;
  readonly overseer: boolean;
  readonly status: CrewDisplayStatus;
  /** The character id this crew member appears as, always one that exists. */
  readonly look: string;
  readonly colorIndex: number;
  /** Who this crew member can dispatch to, from core's `dispatchReach` (ADR-0027). */
  readonly reach: readonly string[];
  /** The hallways that reach uses; empty for the Overseer, which needs none. */
  readonly reachLanes: readonly string[];
  /** Why the last run ended badly, when it did. */
  readonly detail?: string;
  readonly sessionId?: string;
}

export interface DashboardGrant {
  /** `prop:web`, `connector:notion`. */
  readonly key: string;
  /** The in-fiction object word (glossary). */
  readonly object: GlossaryKey;
  /** The real capability's name: a glossary key for a prop, the connector's own name otherwise. */
  readonly real: { readonly term: GlossaryKey } | { readonly name: string };
  readonly scope: "read" | "write";
}

export interface DashboardRoom {
  readonly id: string;
  readonly name: string;
  readonly description?: string;
  readonly sector: string;
  readonly colorIndex: number;
  readonly rect: Rect;
  readonly bridge: boolean;
  readonly crew: readonly DashboardCrew[];
  readonly grants: readonly DashboardGrant[];
  /** A crew member here is blocked. */
  readonly alert: boolean;
}

/** Where a hallway's ID tag sits: a point on its route and its shift there, in lane gaps. */
export interface LaneTag {
  readonly at: Point;
  readonly shift: Point;
}

export interface DashboardLane {
  readonly id: string;
  readonly label: string;
  readonly from: string;
  readonly to: string;
  readonly note?: string;
  /** The route in the lane's direction of travel, `from` to `to`. */
  readonly route: readonly Point[];
  /** The reverse hallway exists too: the two run side by side (ADR-0027). */
  readonly paired: boolean;
  /** The route as straight runs, each with how far its ends sit off the route, in lane gaps. */
  readonly segments: readonly LaneSegment[];
  /** Where the direction chevrons go, each with the way the lane runs there. */
  readonly arrows: readonly LanePoint[];
  readonly tag?: LaneTag;
  /** Dispatches running to crew in a room this hallway joins to the Bridge (ADR-0013 #9). */
  readonly traffic: number;
  /** The room whose color the packets take: the end that is not the Bridge. */
  readonly packetRoom: string;
}

export interface DashboardMission extends DashboardRun {
  readonly status: RunDisplayStatus;
  readonly roomId?: string;
}

export interface Dashboard {
  readonly rooms: readonly DashboardRoom[];
  readonly lanes: readonly DashboardLane[];
  /** Every crew member, the Overseer last (the roster shows it as "+ OV"). */
  readonly crew: readonly DashboardCrew[];
  readonly overseer?: DashboardCrew;
  readonly bridgeId?: string;
  /** Sorted the design's way: blocked, running, queued, halted or failed, done. */
  readonly missions: readonly DashboardMission[];
  readonly liveCount: number;
  readonly alerts: number;
}

const PROP_OBJECT = {
  web: "object.web",
  files: "object.files",
  memory: "object.memory",
} as const satisfies Record<string, GlossaryKey>;
const PROP_REAL = { web: "prop.web", files: "prop.files", memory: "prop.memory" } as const;
const PROP_SCOPE = { web: "read", files: "write", memory: "read" } as const;

export function dashboardModel(input: DashboardInput): Dashboard {
  const { station, agents, activity } = input;
  const overseerAgent = agents.find((a) => a.config.role === "overseer");
  const bridgeId = overseerAgent?.config.roomId;
  const placed = placeRooms(
    station.rooms.map((r) => r.id),
    bridgeId,
  );
  const placement = new Map(placed.map((p) => [p.id, p]));
  const roomOf = new Map(agents.map((a) => [a.id, a.config.roomId]));

  const crew: DashboardCrew[] = agents.map(({ id, config }) => {
    const entry = activity[id] ?? { state: "idle" as const, runs: 0 };
    // The same reach the dispatch policy enforces, so the map shows exactly that (ADR-0027).
    const reach = dispatchReach(id, station, agents);
    const reachLanes = [
      ...new Set(reach.flatMap((r) => (r.via.kind === "lane" ? [r.via.laneId] : []))),
    ];
    return {
      id,
      name: config.name,
      roomId: config.roomId,
      overseer: config.role === "overseer",
      status: crewDisplayStatus(entry),
      look: lookFor(id, config.look),
      colorIndex: placement.get(config.roomId)?.colorIndex ?? 0,
      reach: reach.map((r) => r.agentId),
      reachLanes,
      ...(entry.detail ? { detail: entry.detail } : {}),
      ...(entry.sessionId ? { sessionId: entry.sessionId } : {}),
    };
  });

  const rooms: DashboardRoom[] = station.rooms.flatMap((room) => {
    const p = placement.get(room.id);
    if (!p) return [];
    const here = crew.filter((c) => c.roomId === room.id);
    const connectorIds = [
      ...new Set(
        agents.filter((a) => a.config.roomId === room.id).flatMap((a) => a.config.connectorGrants),
      ),
    ];
    const grants: DashboardGrant[] = [
      ...room.props.map((prop) => ({
        key: `prop:${prop.kind}`,
        object: PROP_OBJECT[prop.kind],
        real: { term: PROP_REAL[prop.kind] },
        scope: PROP_SCOPE[prop.kind],
      })),
      ...connectorIds.map((id) => ({
        key: `connector:${id}`,
        object: "object.connector" as const,
        real: { name: station.connectors.find((c) => c.id === id)?.name ?? id },
        scope: "write" as const,
      })),
    ];
    return [
      {
        id: room.id,
        name: room.name,
        ...(room.description ? { description: room.description } : {}),
        sector: p.sector,
        colorIndex: p.colorIndex,
        rect: p.rect,
        bridge: p.bridge,
        crew: here,
        grants,
        alert: here.some((c) => c.status === "blocked"),
      },
    ];
  });

  // The Overseer's dispatches travel the hallways that touch the Bridge, whichever way they point
  // (it is exempt from hallway direction); a crew member's travel the one hallway policy let them
  // use, from its room to the worker's (ADR-0027). A dispatch inside one room uses no hallway.
  const dispatchedTo = new Map<string, number>();
  const alongLane = new Map<string, number>();
  for (const d of input.dispatches) {
    const room = roomOf.get(d.workerAgentId);
    if (!room) continue;
    const lead = d.leadAgentId ? agents.find((a) => a.id === d.leadAgentId) : overseerAgent;
    if (!lead || lead.config.role === "overseer") {
      dispatchedTo.set(room, (dispatchedTo.get(room) ?? 0) + 1);
    } else if (lead.config.roomId !== room) {
      const key = `${lead.config.roomId}>${room}`;
      alongLane.set(key, (alongLane.get(key) ?? 0) + 1);
    }
  }
  const lanes: DashboardLane[] = station.lanes.map((lane, i) => {
    // A two-way pair (ADR-0027) shares one route, laid from the lower room id, so the two lanes
    // run side by side; each is shifted to the right of its own travel.
    const paired = station.lanes.some((l) => l.from === lane.to && l.to === lane.from);
    const reversed = paired && lane.from > lane.to;
    const [first, second] = reversed ? [lane.to, lane.from] : [lane.from, lane.to];
    const a = placement.get(first);
    const b = placement.get(second);
    const others = placed.filter((p) => p.id !== lane.from && p.id !== lane.to).map((p) => p.rect);
    const far = lane.from === bridgeId ? lane.to : lane.from;
    const touchesBridge = lane.from === bridgeId || lane.to === bridgeId;
    // A Bridge hallway is an org-tree branch down to its room (ADR-0025); others route freely.
    // Laid from `a` to `b`, the pair's shared ends, then turned to this lane's travel (ADR-0027).
    const bridge = touchesBridge && lane.from !== lane.to ? (a?.bridge ? a : b) : undefined;
    const child = bridge === a ? b : a;
    const down = bridge && child ? treeRoute(bridge.rect, child.rect, child.row) : undefined;
    const laid = down
      ? bridge === a
        ? down
        : [...down].reverse()
      : a && b
        ? routeBetween(a.rect, b.rect, others)
        : [];
    const route = reversed ? [...laid].reverse() : laid;
    const center = down ? branchTag(down) : tagPoint(route);
    const onPair = paired ? lanePointAlong(route, PAIRED_LANE_TAG_AT, true) : undefined;
    const tag: LaneTag | undefined = onPair
      ? { at: onPair.at, shift: onPair.shift }
      : center && { at: center, shift: [0, 0] };
    const arrows = (paired ? PAIRED_LANE_ARROWS_AT : LANE_ARROWS_AT).flatMap((u) => {
      const p = lanePointAlong(route, u, paired);
      return p ? [p] : [];
    });
    return {
      id: lane.id,
      label: laneLabel(i),
      from: lane.from,
      to: lane.to,
      ...(lane.note ? { note: lane.note } : {}),
      route,
      paired,
      segments: laneSegments(route, paired),
      arrows,
      ...(tag ? { tag } : {}),
      traffic:
        (touchesBridge ? (dispatchedTo.get(far) ?? 0) : 0) +
        (alongLane.get(`${lane.from}>${lane.to}`) ?? 0),
      packetRoom: touchesBridge ? far : lane.to,
    };
  });

  const missions: DashboardMission[] = sortRuns(input.runs).map((run) => {
    const roomId = roomOf.get(run.agentId);
    return { ...run, status: runDisplayStatus(run.state), ...(roomId ? { roomId } : {}) };
  });

  const overseer = crew.find((c) => c.overseer);
  return {
    rooms,
    lanes,
    crew: [...crew.filter((c) => !c.overseer), ...(overseer ? [overseer] : [])],
    ...(overseer ? { overseer } : {}),
    ...(bridgeId ? { bridgeId } : {}),
    missions,
    liveCount: input.activeRunCount,
    alerts: alertCount(
      crew.map((c) => c.status),
      input.pendingMemoryProposals,
    ),
  };
}
