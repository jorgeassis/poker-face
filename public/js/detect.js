// Deteção de riso local a partir de uma expressão facial "happy" (face-api.js).
// Usa histerese para não ficar a oscilar entre rir/não-rir a cada frame.

const LaughDetector = (() => {
  let modelsLoaded = false;

  async function loadModels() {
    if (modelsLoaded) return;
    await faceapi.nets.tinyFaceDetector.loadFromUri('models');
    await faceapi.nets.faceExpressionNet.loadFromUri('models');
    modelsLoaded = true;
  }

  class Detector {
    constructor(videoEl, { onChange, onScore, enterThreshold = 0.55, exitThreshold = 0.35, intervalMs = 150 } = {}) {
      this.videoEl = videoEl;
      this.onChange = onChange;
      this.onScore = onScore;
      this.enterThreshold = enterThreshold;
      this.exitThreshold = exitThreshold;
      this.intervalMs = intervalMs;
      this.laughing = false;
      this.timer = null;
      this.options = new faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.4 });
    }

    start() {
      if (this.timer) return;
      this.timer = setInterval(() => this.tick(), this.intervalMs);
    }

    stop() {
      clearInterval(this.timer);
      this.timer = null;
    }

    async tick() {
      if (!modelsLoaded || this.videoEl.readyState < 2) return;
      try {
        const result = await faceapi.detectSingleFace(this.videoEl, this.options).withFaceExpressions();
        const happy = result && result.expressions ? result.expressions.happy : 0;
        this.onScore && this.onScore(happy || 0);

        if (!this.laughing && happy >= this.enterThreshold) {
          this.laughing = true;
          this.onChange && this.onChange(true);
        } else if (this.laughing && happy <= this.exitThreshold) {
          this.laughing = false;
          this.onChange && this.onChange(false);
        }
      } catch (err) {
        // frame sem rosto detetável ou erro pontual do modelo: ignora e tenta no próximo tick
      }
    }
  }

  return { loadModels, Detector };
})();
