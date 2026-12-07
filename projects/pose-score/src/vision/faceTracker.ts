import { FilesetResolver, FaceLandmarker } from '@mediapipe/tasks-vision';

/** One ARKit-style blendshape score, 0–1. */
export interface Blendshape {
  categoryName: string;
  score: number;
}

export interface FaceFrame {
  /** null when no face was detected in this frame. */
  blendshapes: Blendshape[] | null;
  /** 478 face landmarks, normalised screen space (mirrored like the preview). */
  landmarks: Array<{ x: number; y: number; z: number }> | null;
  timestamp: number;
}

const EMPTY: FaceFrame = { blendshapes: null, landmarks: null, timestamp: 0 };

export class FaceTracker {
  private landmarker: FaceLandmarker | null = null;
  private lastVideoTime = -1;
  private frame: FaceFrame = EMPTY;

  async init(): Promise<void> {
    const fileset = await FilesetResolver.forVisionTasks('/wasm');
    this.landmarker = await FaceLandmarker.createFromOptions(fileset, {
      baseOptions: {
        modelAssetPath: '/models/face_landmarker.task',
        delegate: 'GPU',
      },
      runningMode: 'VIDEO',
      numFaces: 1,
      outputFaceBlendshapes: true,
      minFaceDetectionConfidence: 0.5,
      minFacePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
  }

  detect(video: HTMLVideoElement, nowMs: number): FaceFrame {
    if (!this.landmarker || video.readyState < 2 || !video.videoWidth) {
      return this.frame;
    }
    if (video.currentTime === this.lastVideoTime) {
      return this.frame;
    }
    this.lastVideoTime = video.currentTime;

    const raw = this.landmarker.detectForVideo(video, nowMs);
    if (!raw.faceLandmarks.length) {
      this.frame = { blendshapes: null, landmarks: null, timestamp: nowMs };
      return this.frame;
    }

    // Mirror x so the overlay lines up with the mirrored preview.
    const landmarks = raw.faceLandmarks[0].map((p) => ({ x: 1 - p.x, y: p.y, z: p.z }));
    const blendshapes = (raw.faceBlendshapes[0]?.categories ?? []).map((c) => ({
      categoryName: c.categoryName,
      score: c.score,
    }));
    this.frame = { blendshapes, landmarks, timestamp: nowMs };
    return this.frame;
  }

  dispose(): void {
    this.landmarker?.close();
    this.landmarker = null;
  }
}
