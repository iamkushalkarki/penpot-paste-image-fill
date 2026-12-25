penpot.ui.open(
  'Paste Image as Fill',
  'https://iamkushalkarki.github.io/penpot-paste-image-fill/index.html',
  {
    width: 320,
    height: 370,
  }
);

function sendSelectionStatus() {
  const sel = penpot.selection || [];
  penpot.ui.sendMessage({
    type: 'selection-change',
    count: sel.length,
    names: sel.slice(0, 3).map((s) => s.name),
  });
}

penpot.on('selectionchange', sendSelectionStatus);

penpot.ui.onMessage(async (msg) => {
  if (!msg || typeof msg !== 'object') return;

  if (msg.type === 'get-selection') {
    sendSelectionStatus();
    return;
  }

  // 1. Paste or Drop image directly as Fill on selected shape(s)
  if (msg.type === 'apply-image-fill') {
    const sel = penpot.selection || [];
    if (sel.length === 0) {
      penpot.ui.sendMessage({
        type: 'status',
        ok: false,
        text: 'Select a rectangle, ellipse, or board first.',
      });
      return;
    }

    try {
      const bytes = new Uint8Array(msg.bytes);
      const imageData = await penpot.uploadMediaData(
        msg.name || 'pasted-image',
        bytes,
        msg.mimeType || 'image/png'
      );

      let updated = 0;
      for (const shape of sel) {
        if ('fills' in shape) {
          const newFill = { fillImage: imageData, fillOpacity: 1 };
          if (msg.keepExisting && Array.isArray(shape.fills)) {
            // Put image behind existing overlays/gradients
            shape.fills = [newFill, ...shape.fills];
          } else {
            shape.fills = [newFill];
          }
          updated++;
        }
      }

      penpot.ui.sendMessage({
        type: 'status',
        ok: true,
        text: `Applied image fill to ${updated} shape${updated === 1 ? '' : 's'}!`,
      });
    } catch (err) {
      penpot.ui.sendMessage({
        type: 'status',
        ok: false,
        text: `Error: ${err && err.message ? err.message : String(err)}`,
      });
    }
    return;
  }

  // 2. Transfer fillImage from a pasted Penpot image shape onto another selected shape
  if (msg.type === 'transfer-from-selection') {
    const sel = penpot.selection || [];
    if (sel.length < 2) {
      penpot.ui.sendMessage({
        type: 'status',
        ok: false,
        text: 'Select BOTH the pasted image and the target shape(s).',
      });
      return;
    }

    const source = sel.find(
      (s) => Array.isArray(s.fills) && s.fills.some((f) => f.fillImage)
    );
    if (!source) {
      penpot.ui.sendMessage({
        type: 'status',
        ok: false,
        text: 'None of the selected shapes contains an image fill.',
      });
      return;
    }

    const imgFill = source.fills.find((f) => f.fillImage);
    const targets = sel.filter((s) => s.id !== source.id && 'fills' in s);
    for (const target of targets) {
      const newFill = { fillImage: imgFill.fillImage, fillOpacity: 1 };
      if (msg.keepExisting && Array.isArray(target.fills)) {
        target.fills = [newFill, ...target.fills];
      } else {
        target.fills = [newFill];
      }
    }

    if (msg.deleteSource) {
      source.remove();
    }

    penpot.ui.sendMessage({
      type: 'status',
      ok: true,
      text: `Transferred image fill to ${targets.length} shape${targets.length === 1 ? '' : 's'}!`,
    });
  }
});
