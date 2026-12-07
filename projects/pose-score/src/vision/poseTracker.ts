import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';

/** 33 MediaPipe Pose landmarks, normalised screen space (origin top-left). */
export interface Landmark {
  x: number;
  y: number;
  z: number;
  visibility?: number;
}

export interface PoseFrame {
  /** null when no person was detected in this frame. */
  landmarks: Landmark[] | null;
  timestamp: number;
}

const EMPTY: PoseFrame = { landmarks: null, timestamp: 0 };

export class PoseTracker {
  private landmarker: PoseLandmarker | null = null;
  private lastVideoTime = -1;
  private frame: PoseFrame = EMPTY;

  async init(): Promise<void> {
    // wasm + model are vendored under /public, so this works fully offline.
    const fileset = await FilesetResolver.forVisionTasks('/wasm');
    this.landmarker = await PoseLandmarker.createFromOptions(fileset, {
      baseOptions: {
        modelAssetPath: '/models/pose_landmarker_lite.task',
        delegate: 'GPU',
      },
      runningMode: 'VIDEO',
      numPoses: 1,
      minPoseDetectionConfidence: 0.5,
      minPosePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
  }

  /**
   * Runs detection if the video has advanced since the last call, otherwise
   * returns the previous frame. Cheap to call every animation frame.
   */
  detect(video: HTMLVideoElement, nowMs: number): PoseFrame {
    if (!this.landmarker || video.readyState < 2 || !video.videoWidth) {
      return this.frame;
    }
    if (video.currentTime === this.lastVideoTime) {
      return this.frame;
    }
    this.lastVideoTime = video.currentTime;

    const raw = this.landmarker.detectForVideo(video, nowMs);
    if (!raw.landmarks.length) {
      this.frame = { landmarks: null, timestamp: nowMs };
      return this.frame;
    }

    // The preview is mirrored (CSS scaleX(-1)) so flip x to keep the overlay
    // aligned with what the user sees.
    const landmarks = raw.landmarks[0].map((p) => ({
      x: 1 - p.x,
      y: p.y,
      z: p.z,
      visibility: p.visibility,
    }));
    this.frame = { landmarks, timestamp: nowMs };
    return this.frame;
  }

  dispose(): void {
    this.landmarker?.close();
    this.landmarker = null;
  }
}

/** Named landmark indices, a subset of the 33 MediaPipe pose landmarks. */
export const LM = {
  NOSE: 0,
  LEFT_EYE_INNER: 1,
  LEFT_EYE: 2,
  RIGHT_EYE: 3,
  LEFT_EAR: 7,
  RIGHT_EAR: 8,
  LEFT_SHOULDER: 11,
  RIGHT_SHOULDER: 12,
  LEFT_ELBOW: 13,
  RIGHT_ELBOW: 14,
  LEFT_WRIST: 15,
  RIGHT_WRIST: 16,
  LEFT_PINKY: 17,
  RIGHT_PINKY: 18,
  LEFT_INDEX: 19,
  RIGHT_INDEX: 20,
  LEFT_THUMB: 21,
  RIGHT_THUMB: 22,
  LEFT_HIP: 23,
  RIGHT_HIP: 24,
  LEFT_KNEE: 25,
  RIGHT_KNEE: 26,
  LEFT_ANKLE: 27,
  RIGHT_ANKLE: 28,
} as const;

/** Bone pairs for drawing the skeleton. */
export const POSE_BONES: ReadonlyArray<readonly [number, number]> = [
  [11, 12], // shoulders
  [11, 13], [13, 15], // left arm
  [12, 14], [14, 16], // right arm
  [11, 23], [12, 24], // torso
  [23, 24], // hips
  [23, 25], [25, 27], // left leg
  [24, 26], [26, 28], // right leg
];

/** Landmarks used for scoring and drawing; face landmarks excluded. */
export const BODY_LM = [
  0, 7, 8, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28,
] as const;
