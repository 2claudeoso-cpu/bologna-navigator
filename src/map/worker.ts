import * as maplibregl from "maplibre-gl";
// Il worker di MapLibre 6 viene cercato con un URL relativo al modulo, che il bundler perde.
// Lo faccio impacchettare da Vite come worker ES autonomo e passo l'URL a MapLibre.
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";

maplibregl.setWorkerUrl(workerUrl);
