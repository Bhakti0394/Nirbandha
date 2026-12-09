/**
 * Head pose from the face model.
 *
 * MediaPipe can return the facial transformation matrix alongside the
 * landmarks. Decomposing it gives the absolute pitch/yaw/roll of the head in
 * degrees, which the gaze engine uses to compensate for head movement after
 * calibration: gaze-in-space = gaze-in-eye + head orientation, so a head shift
 * of one degree moves the looked-at screen point by one degree.
 *
 * A landmark-only proxy is kept as a fallback (and to agree on the sign
 * convention of the matrix, which differs between model builds). All angles are
 * in degrees. The calibration reference pose is subtracted before use, so
 * absolute offsets never need to be exact.
 */

export type HeadPose = {
  pitch: number;
  yaw: number;
  roll: number;
  /**
   * Translation from the facial transformation matrix, in the model's own
   * units. Only relative values matter (the estimator standardises them), so
   * they are used as a head-position feature rather than a metric distance.
   */
  tx?: number;
  ty?: number;
  tz?: number;
};

type HeadLandmark = { x: number; y: number; z?: number };

const RAD_TO_DEG = 180 / Math.PI;

/** Column-major 4x4 rotation matrix, as returned by MediaPipe. */
export function headPoseFromMatrix(matrix?: ArrayLike<number> | null): HeadPose | null {
  if (!matrix || matrix.length < 16) return null;
  const r00 = matrix[0];
  const r10 = matrix[1];
  const r20 = matrix[2];
  const r21 = matrix[6];
  const r22 = matrix[10];
  if (
    r00 === undefined ||
    r10 === undefined ||
    r20 === undefined ||
    r21 === undefined ||
    r22 === undefined ||
    !Number.isFinite(r00 + r10 + r20 + r21 + r22)
  ) {
    return null;
  }

  const translation = [matrix[12], matrix[13], matrix[14]];
  const values = translation.map((value) =>
    typeof value === "number" && Number.isFinite(value) ? value : 0,
  );
  const tx = values[0] ?? 0;
  const ty = values[1] ?? 0;
  const tz = values[2] ?? 0;

  return {
    pitch: Math.atan2(r21, r22) * RAD_TO_DEG,
    yaw: Math.atan2(-r20, Math.hypot(r00, r10)) * RAD_TO_DEG,
    roll: Math.atan2(r10, r00) * RAD_TO_DEG,
    tx,
    ty,
    tz,
  };
}

/**
 * Approximate head angles from eye corners and the nose. Coarser than the
 * matrix, but always available and with the same sign convention as the rest of
 * the gaze estimate.
 */
export function headPoseFromLandmarks(landmarks: HeadLandmark[] | null): HeadPose | null {
  if (!landmarks || landmarks.length < 169) return null;
  const left = landmarks[33];
  const right = landmarks[263];
  const nose = landmarks[1];
  if (!left || !right || !nose) return null;

  const eyeMidX = (left.x + right.x) / 2;
  const eyeMidY = (left.y + right.y) / 2;
  const eyeDistance = Math.max(0.008, Math.hypot(right.x - left.x, right.y - left.y));

  const noseX = (nose.x - eyeMidX) / eyeDistance;
  const noseY = (nose.y - eyeMidY) / eyeDistance;
  const roll = Math.atan2(right.y - left.y, right.x - left.x) * RAD_TO_DEG;

  return {
    yaw: Math.atan2(noseX, 0.55) * RAD_TO_DEG,
    // The nose sits below the eye line in a neutral pose; remove that offset so
    // a level head reads as roughly zero.
    pitch: Math.atan2(noseY - 0.35, 0.9) * RAD_TO_DEG,
    roll,
  };
}

function smoothPose(previous: HeadPose, next: HeadPose, alpha = 0.25): HeadPose {
  const smooth = (a: number, b: number) => a + (b - a) * alpha;
  return {
    pitch: smooth(previous.pitch, next.pitch),
    yaw: smooth(previous.yaw, next.yaw),
    roll: smooth(previous.roll, next.roll),
    tx: smooth(previous.tx ?? 0, next.tx ?? 0),
    ty: smooth(previous.ty ?? 0, next.ty ?? 0),
    tz: smooth(previous.tz ?? 0, next.tz ?? 0),
  };
}

/**
 * Smooths the pose and aligns the matrix signs with the landmark proxy once, so
 * a head turn always moves the cursor in the same direction as the shipped
 * nose-based estimate did.
 */
export class HeadPoseTracker {
  private smoothed: HeadPose | null = null;
  private yawSignSum = 0;
  private pitchSignSum = 0;
  private signSamples = 0;

  public update(
    matrix: ArrayLike<number> | null | undefined,
    landmarks: HeadLandmark[] | null,
  ): HeadPose | null {
    const fromMatrix = headPoseFromMatrix(matrix);
    const fromLandmarks = headPoseFromLandmarks(landmarks);
    let raw = fromMatrix ?? fromLandmarks;
    if (!raw) return this.smoothed;

    if (fromMatrix && fromLandmarks) {
      this.yawSignSum += Math.sign(fromMatrix.yaw * fromLandmarks.yaw);
      this.pitchSignSum += Math.sign(fromMatrix.pitch * fromLandmarks.pitch);
      this.signSamples += 1;
    }

    if (fromMatrix && this.signSamples >= 5) {
      const yawSign = this.yawSignSum < 0 ? -1 : 1;
      const pitchSign = this.pitchSignSum < 0 ? -1 : 1;
      if (yawSign !== 1 || pitchSign !== 1) {
        raw = {
          pitch: raw.pitch * pitchSign,
          yaw: raw.yaw * yawSign,
          roll: raw.roll * yawSign,
        };
      }
    }

    this.smoothed = this.smoothed ? smoothPose(this.smoothed, raw) : raw;
    return this.smoothed;
  }

  public get value(): HeadPose | null {
    return this.smoothed;
  }

  public reset(): void {
    this.smoothed = null;
    this.yawSignSum = 0;
    this.pitchSignSum = 0;
    this.signSamples = 0;
  }
}
