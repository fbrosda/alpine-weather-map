/** Bright Sky /current_weather and /weather response shapes (subset we use). */
export interface BrightSkySourceRaw {
  id: number;
  dwd_station_id?: string | null;
  observation_type?: string | null;
  lat?: number | null;
  lon?: number | null;
  height?: number | null;
  station_name?: string | null;
  wmo_station_id?: string | null;
  first_record?: string | null;
  last_record?: string | null;
}

export interface BrightSkyWeatherRaw {
  timestamp?: string | null;
  source_id?: number | null;
  temperature?: number | null;
  wind_direction?: number | null;
  wind_speed?: number | null;
  wind_gust_direction?: number | null;
  wind_gust_speed?: number | null;
  // /current_weather uses suffixed names; keep both.
  wind_direction_10?: number | null;
  wind_direction_30?: number | null;
  wind_direction_60?: number | null;
  wind_speed_10?: number | null;
  wind_speed_30?: number | null;
  wind_speed_60?: number | null;
  wind_gust_direction_10?: number | null;
  wind_gust_direction_30?: number | null;
  wind_gust_direction_60?: number | null;
  wind_gust_speed_10?: number | null;
  wind_gust_speed_30?: number | null;
  wind_gust_speed_60?: number | null;
  [key: string]: unknown;
}

export interface BrightSkyCurrentResponse {
  weather?: BrightSkyWeatherRaw | null;
  sources?: readonly BrightSkySourceRaw[];
}

export interface BrightSkyWeatherResponse {
  weather?: readonly BrightSkyWeatherRaw[];
  sources?: readonly BrightSkySourceRaw[];
}

export interface CdcDailyRow {
  stationId: string;
  /** UTC epoch seconds at 00:00:00Z for the observation day. */
  ts: number;
  /** Snow depth in cm, or null when missing. */
  snowDepthCm: number | null;
}
