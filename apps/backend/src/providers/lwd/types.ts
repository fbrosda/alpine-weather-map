/**
 * Raw LWD Bayern shapes. These types must not leave the LWD adapter.
 * Verified against live responses 2026-12-14 (see __fixtures__).
 */

export interface LwdPosition {
  readonly lat: number;
  readonly lng: number;
  readonly alt: number | null;
}

export interface LwdStationRaw {
  readonly stationId: string;
  readonly name: string;
  readonly position: LwdPosition;
  readonly altitude?: string;
  readonly altitudeSnowheight?: string;
  readonly altitudeTemperature?: string;
  readonly altitudeWind?: string;
  readonly regionName?: string;
  readonly updatedAt?: string;
  readonly url?: string;
}

export interface LwdObservationRaw {
  readonly TS: string;
  readonly ID: string;
  readonly TL?: number | null;
  readonly TO?: number | null;
  readonly HS?: number | null;
  readonly dd?: number | null;
  readonly ff?: number | null;
  readonly ffBoe?: number | null;
}
