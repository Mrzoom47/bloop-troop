// FS.art: the public art contract, assembled from the art-*.js files.
(function () {
  'use strict';
  const FS = globalThis.FS, T = globalThis.THREE, K = FS.artkit;
  const parts = Object.assign({}, { diver: FS.artDivers.diver }, FS.artCreatures, FS.artStation, FS.artScenes);
  FS.art = {
    ...parts,
    init(renderer) {
      K.textures(); K.U.uPaint.value = K.textures().paint;
      if (renderer) {
        renderer.outputColorSpace = T.SRGBColorSpace;
        renderer.toneMapping = T.NeutralToneMapping; renderer.toneMappingExposure = 1;
      }
    },
  };
})();
