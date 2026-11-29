'use strict';
window.faceAnalysis = (() => {
  let loading;
  async function engine() {
    if (!loading) {
      loading = (async () => {
        const { FilesetResolver, FaceLandmarker } = await import('./engine/vision.mjs');
        const files = await FilesetResolver.forVisionTasks('./engine/wasm');
        return FaceLandmarker.createFromOptions(files, {
          baseOptions: { modelAssetPath: './engine/face_landmarker.task', delegate: 'CPU' },
          runningMode: 'IMAGE', numFaces: 2, outputFaceBlendshapes: false,
          outputFacialTransformationMatrixes: false
        });
      })().catch(error => { loading = undefined; throw error });
    }
    return loading;
  }

  // MediaPipe face mesh indices, in unmirrored image coordinates.
  function readMesh(mesh, width, height) {
    const at = index => [mesh[index].x, mesh[index].y];
    const middle = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const browIn = middle(at(55), at(107));
    const oppositeBrow = middle(at(285), at(336));
    const p = { center: middle(browIn, oppositeBrow), browIn,
      browOut: middle(at(46), at(70)), eyeIn: at(133), eyeOut: at(33),
      tip: at(1), wingL: at(129), wingR: at(358) };
    const oppositeEye = at(362);
    if (![...Object.values(p), oppositeBrow, oppositeEye].every(pair =>
      pair.every(value => Number.isFinite(value) && value >= 0 && value <= 1))) {
      return { issue: '臉部超出照片邊緣。請選擇眉眼與鼻部完整入鏡的照片。' };
    }
    const left = middle(p.eyeIn, p.eyeOut), right = middle(oppositeEye, at(263));
    const span = right[0] - left[0];
    const roll = Math.abs(Math.atan2((right[1] - left[1]) * height, span * width));
    const offset = Math.abs(p.tip[0] - (left[0] + right[0]) / 2);
    if (span <= 0 || roll > Math.PI / 12 || offset > span * .30) {
      return { issue: '臉部偏轉或傾斜，會影響寬度比較。請平視鏡頭、讓雙眼大致水平後重拍。' };
    }
    if (span * width < 30) {
      return { issue: '照片中的臉太小，眉眼細節不足。請靠近一點或裁切後再選取。' };
    }
    return { points: p, oppositeBrow, oppositeEye };
  }

  async function analyze(image, stage, current) {
    stage('loading');
    const model = await engine();
    if (!current()) return;
    stage('locating');
    // Allow the status to paint before the synchronous inference call.
    await new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)));
    if (!current()) return;
    const ratio = Math.min(1, 1400 / Math.max(image.naturalWidth, image.naturalHeight));
    const input = document.createElement('canvas');
    input.width = Math.max(1, Math.round(image.naturalWidth * ratio));
    input.height = Math.max(1, Math.round(image.naturalHeight * ratio));
    try {
      input.getContext('2d').drawImage(image, 0, 0, input.width, input.height);
      const { faceLandmarks } = model.detect(input);
      if (!faceLandmarks.length) return { issue: '沒有偵測到清楚的人臉。請選擇光線充足、單人正面的照片。' };
      if (faceLandmarks.length !== 1) return { issue: '照片中偵測到多張臉。請裁切到只剩要觀察的那一位，再重新選取。' };
      return readMesh(faceLandmarks[0], input.width, input.height);
    } finally {
      input.width = input.height = 1;
    }
  }
  return { analyze };
})();
