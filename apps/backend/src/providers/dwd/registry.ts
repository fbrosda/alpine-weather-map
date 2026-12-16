import type { Station } from "@alpine/shared";
import { brightSkyStationId, DWD_BRIGHTSKY_PROVIDER_ID } from "./parse.js";

/**
 * DWD station registry used by this project (valley/lowland complement to LWD).
 *
 * Coordinates/elevations are taken from Bright Sky/DWD station metadata
 * (verified 2026-12-14 via Bright Sky sources; see docs/DATA-SOURCES.md).
 * The list is intentionally small and explicit: it covers the Bavarian/Alpine
 * foothill range needed for lapse-rate fitting and a few reference points.
 * The full DWD network is not hard-coded here.
 */
export const DWD_BRIGHTSKY_STATIONS: readonly Station[] = [
  {
    id: brightSkyStationId("02559"),
    provider: DWD_BRIGHTSKY_PROVIDER_ID,
    externalId: "02559",
    name: "Kempten",
    lat: 47.7233,
    lon: 10.3348,
    elevationM: 705.2,
    role: "valley",
    regionName: "Allgäu",
    active: true,
  },
  {
    id: brightSkyStationId("01550"),
    provider: DWD_BRIGHTSKY_PROVIDER_ID,
    externalId: "01550",
    name: "Garmisch-Partenkirchen",
    lat: 47.483,
    lon: 11.0621,
    elevationM: 719.3,
    role: "valley",
    regionName: "Werdenfels",
    active: true,
  },
  {
    id: brightSkyStationId("03730"),
    provider: DWD_BRIGHTSKY_PROVIDER_ID,
    externalId: "03730",
    name: "Oberstdorf",
    lat: 47.3984,
    lon: 10.2759,
    elevationM: 805.8,
    role: "valley",
    regionName: "Allgäu",
    active: true,
  },
  {
    id: brightSkyStationId("03679"),
    provider: DWD_BRIGHTSKY_PROVIDER_ID,
    externalId: "03679",
    name: "Kiefersfelden-Gach",
    lat: 47.6187,
    lon: 12.1665,
    elevationM: 518.0,
    role: "valley",
    regionName: "Inn valley",
    active: true,
  },
  {
    id: brightSkyStationId("05792"),
    provider: DWD_BRIGHTSKY_PROVIDER_ID,
    externalId: "05792",
    name: "Zugspitze",
    lat: 47.421,
    lon: 10.9848,
    elevationM: 2956.0,
    role: "alpine",
    regionName: "Wetterstein",
    active: true,
  },
  {
    id: brightSkyStationId("04104"),
    provider: DWD_BRIGHTSKY_PROVIDER_ID,
    externalId: "04104",
    name: "Regensburg",
    lat: 49.0425,
    lon: 12.1019,
    elevationM: 365.4,
    role: "valley",
    regionName: "Oberpfalz",
    active: true,
  },
  {
    id: brightSkyStationId("03379"),
    provider: DWD_BRIGHTSKY_PROVIDER_ID,
    externalId: "03379",
    name: "Muenchen-Stadt",
    lat: 48.1632,
    lon: 11.5429,
    elevationM: 515.4,
    role: "valley",
    regionName: "Munich",
    active: true,
  },
  {
    id: brightSkyStationId("04911"),
    provider: DWD_BRIGHTSKY_PROVIDER_ID,
    externalId: "04911",
    name: "Straubing",
    lat: 48.8275,
    lon: 12.5597,
    elevationM: 350.5,
    role: "valley",
    regionName: "Gäuboden",
    active: true,
  },
] as const;
