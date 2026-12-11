import { z } from "zod";

/** Livelli dell'app. Mappatura OSM: 0→L0, -1→S, -2→K, -3→H, -4→AV. */
export const Level = z.enum(["L0", "S", "K", "H", "AV"]);
export type Level = z.infer<typeof Level>;

/** Esistenza: chi conferma che l'elemento c'è. */
export const Existence = z.enum(["official", "secondary", "unverified"]);
/** Posizione: da dove viene la geometria. */
export const Position = z.enum(["surveyed", "derived", "approximate"]);
// nota: "surveyed" arriva dalle correzioni sul posto (data/overrides, applicate da build_data.py)
export type Existence = z.infer<typeof Existence>;
export type Position = z.infer<typeof Position>;

export const LonLat = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]);

export const EdgeType = z.enum(["walk", "stairs", "escalator", "elevator", "ramp"]);
export type EdgeType = z.infer<typeof EdgeType>;

export const GraphNode = z.object({
  id: z.string(),
  level: Level,
  coord: LonLat,
  osm: z.string().optional(),
  landmark: z.string().optional(),
  poi: z.string().optional(),
  assetId: z.string().optional(),
  synthetic: z.string().optional(),
});
export type GraphNode = z.infer<typeof GraphNode>;

export const GraphEdge = z.object({
  id: z.string(),
  from: z.string(),
  to: z.string(),
  type: EdgeType,
  accessible: z.boolean(),
  /** true: percorribile solo from→to (scale mobili). */
  oneway: z.boolean(),
  lengthM: z.number().nonnegative(),
  costS: z.number().positive(),
  assetId: z.string().optional(),
  osmWay: z.string().optional(),
  osmNode: z.string().optional(),
  synthetic: z.string().optional(),
  /** Arco che attraversa un tratto non mappato (es. hall AV centrale): geometria stimata. */
  approximate: z.boolean().optional(),
  levelHow: z.string().optional(),
});
export type GraphEdge = z.infer<typeof GraphEdge>;

export const LevelMeta = z.object({ name: z.string(), z: z.number(), zSource: z.string() });

export const Graph = z.object({
  generated: z.string(),
  osmBase: z.string().nullable().optional(),
  attribution: z.string(),
  levels: z.record(Level, LevelMeta),
  params: z.record(z.string(), z.number()),
  nodes: z.array(GraphNode),
  edges: z.array(GraphEdge),
});
export type Graph = z.infer<typeof Graph>;

export const PointGeometry = z.object({ type: z.literal("Point"), coordinates: LonLat });

export const Poi = z.object({
  id: z.string(),
  name: z.string(),
  category: z.string(),
  level: Level,
  /** null = esistenza nota ma posizione non disponibile: mai inventata. */
  geometry: PointGeometry.nullable(),
  nodeId: z.string().nullable(),
  info: z.record(z.string(), z.unknown()),
  sources: z.array(z.string()).min(1),
  existence: Existence,
  position: Position,
  updatedAt: z.string(),
  osm: z.string().optional(),
});
export type Poi = z.infer<typeof Poi>;

export const Source = z.object({ id: z.string(), label: z.string(), url: z.string().url().optional(), accessed: z.string() });

export const PoiFile = z.object({
  generated: z.string(),
  osmBase: z.string().nullable().optional(),
  attribution: z.string(),
  sources: z.array(Source),
  pois: z.array(Poi),
});
export type PoiFile = z.infer<typeof PoiFile>;

/** Punti di riferimento per orientarsi (piazze, edifici, parcheggi, trasporti): da OSM, vedi scripts/py/build_landmarks.py. */
export const LandmarkKind = z.enum(["hall", "square", "street", "parking", "transport", "landmark"]);
export const Landmark = z.object({
  id: z.string(),
  name: z.string(),
  label: z.string(),
  kind: LandmarkKind,
  levels: z.array(Level).min(1),
  /** all'aperto: sui piani interrati si mostra in trasparenza, come riferimento "sopra di te" */
  outdoor: z.boolean(),
  coord: LonLat,
  osm: z.string(),
  existence: Existence,
  position: Position,
  sources: z.array(z.string()),
});
export type Landmark = z.infer<typeof Landmark>;
/** Area della stazione: edifici building=train_station e inviluppo visivo (derivato, approssimato). */
export const StationArea = z.object({
  buildings: z.array(z.string()),
  /** tettoie OSM (building=roof) dentro la stazione: in 3D diventano pensiline sottili */
  roofs: z.array(z.string()).default([]),
  envelope: z.array(LonLat),
  derivation: z.string(),
  existence: Existence,
  position: Position,
});
export type StationArea = z.infer<typeof StationArea>;
export const LandmarkFile = z.object({
  generated: z.string(),
  osmBase: z.string().optional(),
  attribution: z.string(),
  landmarks: z.array(Landmark),
  station: StationArea,
});
export type LandmarkFile = z.infer<typeof LandmarkFile>;

/** Scale fisse e mobili in 3D (scripts/py/build_stairs3d.py): tracciato dal piano basso al piano alto. */
export const Stair3D = z.object({
  id: z.string(),
  osm: z.string(),
  type: z.enum(["stairs", "escalator"]),
  levels: z.array(Level).min(1),
  sameLevel: z.boolean(),
  coords: z.array(LonLat).min(2),
  width: z.number().positive(),
  widthStatus: z.enum(["osm", "derived", "approximate"]),
  widthSource: z.string(),
  stepCount: z.number().int().positive().nullable(),
  stepSource: z.string(),
  handrail: z.string().nullable().optional(),
  existence: Existence,
  position: Position,
  sources: z.array(z.string()),
});
export type Stair3D = z.infer<typeof Stair3D>;
export const Stairs3DFile = z.object({ generated: z.string(), attribution: z.string(), riserM: z.number(), items: z.array(Stair3D) });
export type Stairs3DFile = z.infer<typeof Stairs3DFile>;

/** Foto con licenza libera (scripts/py/build_photos.py). Posizione solo da coordinate della fotocamera. */
export const Photo = z.object({
  id: z.string(),
  file: z.string(),
  thumb: z.string(),
  width: z.number().nullable().optional(),
  height: z.number().nullable().optional(),
  title: z.string(),
  description: z.string(),
  author: z.string(),
  license: z.string(),
  licenseUrl: z.string().nullable().optional(),
  sourceUrl: z.string().nullable().optional(),
  date: z.string().nullable(),
  year: z.number().nullable(),
  level: Level.nullable(),
  levelHow: z.string().nullable(),
  coord: LonLat.nullable(),
  position: z.literal("approximate").nullable(),
  positionSource: z.string().nullable(),
  pois: z.array(z.string()),
  tags: z.array(z.string()),
  existence: Existence,
  sources: z.array(z.string()),
});
export type Photo = z.infer<typeof Photo>;
export const PhotosFile = z.object({
  generated: z.string(),
  source: z.string(),
  rules: z.string(),
  items: z.array(Photo),
  skipped: z.array(z.object({ pageid: z.number(), title: z.string(), reason: z.string() })),
});
export type PhotosFile = z.infer<typeof PhotosFile>;

export const AssetStatus = z.enum(["unknown", "in_service", "out_of_service"]);
export type AssetStatus = z.infer<typeof AssetStatus>;

export const Asset = z.object({
  id: z.string(),
  type: z.enum(["elevator", "escalator"]),
  name: z.string(),
  levels: z.array(Level).min(2),
  from: Level.optional(),
  to: Level.optional(),
  coord: LonLat,
  osm: z.string(),
  existence: Existence,
  position: Position,
  sources: z.array(z.string()).min(1),
  derivation: z.string(),
  note: z.string().optional(),
  /** Stato live: "unknown" finché una fonte (o una segnalazione) non dice altro. */
  status: AssetStatus,
  statusSource: z.string().nullable(),
  statusUpdatedAt: z.string().nullable(),
});
export type Asset = z.infer<typeof Asset>;

export const AssetFile = z.object({ generated: z.string(), attribution: z.string(), assets: z.array(Asset) });
export type AssetFile = z.infer<typeof AssetFile>;

/** Binari che NON esistono: la ricerca lo spiega, non li crea. */
export const NON_EXISTENT_TRACKS = ["12", "13", "14", "15", "20", "21", "22", "23", "24", "25", "26", "27"] as const;
/** Binario 5 della stazione principale: non confermato (RFI cita solo 5 Ovest, OSM non lo ha). */
export const UNCONFIRMED_TRACKS = ["5"] as const;
