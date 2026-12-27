export interface LiveMapMarker {
  lat: number;
  lng: number;
  heading?: number;
  label: string;
}

export interface LiveMapViewProps {
  /** No rounded corners: for a map that fills the whole page. */
  square?: boolean;
  // The moving party — whoever's GPS is being broadcast (almost always
  // the partner; see PartnersService.updateLocation).
  partner: LiveMapMarker | null;
  // The fixed point the partner is heading to/from — the booking address
  // for the customer's view, or the customer's own device position when
  // the partner-side screen wants to show it. Not live-tracked itself.
  destination: LiveMapMarker | null;
  height?: number;
  /** The road path still ahead of the partner. When absent, a dashed straight line is drawn instead. */
  route?: { lat: number; lng: number }[] | null;
  /** Seconds until the partner arrives; shown as "Arriving in N min". */
  etaSeconds?: number | null;
  /**
   * Navigation mode: the camera stays on the partner and turns with their heading, tilted like a driving
   * app. Off, the map frames the partner and the destination together.
   */
  follow?: boolean;
  /** Called when the user drags the map (so a driving screen can switch follow off and offer "Re-centre"). */
  onUserPan?: () => void;
  /** A dog walk's path so far: drawn as an orange line from a start dot, and kept in view. */
  trail?: { lat: number; lng: number }[] | null;
  /** A photo for the moving marker (the pet on a walk), in an orange ring. Without it the marker is a paw. */
  partnerPhotoUrl?: string | null;
}
