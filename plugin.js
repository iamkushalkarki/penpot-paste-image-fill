penpot.ui.open(
  'Paste Image as Fill',
  `/penpot-paste-image-fill/index.html?theme=${penpot.theme}`,
  {
    width: 320,
    height: 410,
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

function createCoveredImageRect(imageData, target, name) {
  const rect = penpot.createRectangle();
  rect.name = name || 'Image';

  const imgW = imageData.width || target.width;
  const imgH = imageData.height || target.height;
  // Cover-fit while preserving natural aspect ratio
  const scale = Math.max(target.width / imgW, target.height / imgH);
  const w = Math.round(imgW * scale);
  const h = Math.round(imgH * scale);

  rect.resize(w, h);
  rect.proportionLock = true;
  rect.fills = [{ fillImage: imageData, fillOpacity: 1 }];
  rect.x = target.x + Math.round((target.width - w) / 2);
  rect.y = target.y + Math.round((target.height - h) / 2);
  return rect;
}

function applyImageToTarget(target, imageData, opts) {
  const mode = opts.mode || 'moveable';
  const name = opts.name || 'Pasted Image';

  // Mode 1: Direct Fill (fixed inside shape.fills)
  if (mode === 'fill') {
    if (!('fills' in target)) return null;
    const newFill = { fillImage: imageData, fillOpacity: 1 };
    if (opts.keepExisting && Array.isArray(target.fills)) {
      target.fills = [newFill, ...target.fills];
    } else {
      target.fills = [newFill];
    }
    return target;
  }

  // Mode 2: Moveable / Crop (clipped Board child OR Mask Group)
  const imgRect = createCoveredImageRect(imageData, target, name);

  if (target.type === 'board') {
    target.clipContent = true;
    const ox = Math.round((target.width - imgRect.width) / 2);
    const oy = Math.round((target.height - imgRect.height) / 2);

    // Place behind existing children (text/badges stay on top)
    target.insertChild(0, imgRect);

    if (target.flex || target.grid) {
      if (imgRect.layoutChild) {
        imgRect.layoutChild.absolute = true;
      }
      imgRect.x = target.x + ox;
      imgRect.y = target.y + oy;
    } else {
      imgRect.x = target.x + ox;
      imgRect.y = target.y + oy;
    }
    return imgRect;
  }

  // If already inside a mask group, replace/add inside the same mask group
  if (target.parent && target.parent.type === 'group' && target.parent.isMask()) {
    const maskGroup = target.parent;
    maskGroup.appendChild(imgRect);
    return imgRect;
  }

  // Non-board shape (rectangle, ellipse, path, etc.) -> create Penpot Mask Group
  // In Penpot masks, the first (bottommost) shape in the group acts as the mask
  const maskGroup = penpot.group([target, imgRect]);
  if (maskGroup) {
    maskGroup.name = `${target.name} (Image Mask)`;
    maskGroup.makeMask();
  }
  return imgRect;
}

penpot.ui.onMessage(async (msg) => {
  if (!msg || typeof msg !== 'object') return;

  if (msg.type === 'get-selection') {
    sendSelectionStatus();
    return;
  }

  // 1. Paste or Drop image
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

      const createdOrUpdated = [];
      for (const shape of sel) {
        const res = applyImageToTarget(shape, imageData, {
          mode: msg.mode || 'moveable',
          keepExisting: !!msg.keepExisting,
          name: msg.name || 'Pasted Image',
        });
        if (res) createdOrUpdated.push(res);
      }

      // Select the newly placed moveable image(s) so user can drag/resize immediately
      if ((msg.mode || 'moveable') === 'moveable' && createdOrUpdated.length > 0) {
        penpot.selection = createdOrUpdated;
      }

      penpot.ui.sendMessage({
        type: 'status',
        ok: true,
        text:
          (msg.mode || 'moveable') === 'moveable'
            ? `Placed moveable image in ${createdOrUpdated.length} shape${createdOrUpdated.length === 1 ? '' : 's'} — drag to pan/resize!`
            : `Applied fixed image fill to ${createdOrUpdated.length} shape${createdOrUpdated.length === 1 ? '' : 's'}!`,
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

  // 2. Transfer fillImage from a pasted Penpot image onto target shape(s)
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
    const targets = sel.filter((s) => s.id !== source.id);
    const placed = [];
    for (const target of targets) {
      const res = applyImageToTarget(target, imgFill.fillImage, {
        mode: msg.mode || 'moveable',
        keepExisting: !!msg.keepExisting,
        name: source.name || 'Transferred Image',
      });
      if (res) placed.push(res);
    }

    if (msg.deleteSource) {
      source.remove();
    }

    if ((msg.mode || 'moveable') === 'moveable' && placed.length > 0) {
      penpot.selection = placed;
    }

    penpot.ui.sendMessage({
      type: 'status',
      ok: true,
      text: `Placed image into ${placed.length} shape${placed.length === 1 ? '' : 's'}!`,
    });
  }
});
