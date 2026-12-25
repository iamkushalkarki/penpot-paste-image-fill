const PLUGIN_VERSION = '1.3';

penpot.ui.open(
  `Paste Image as Fill v${PLUGIN_VERSION}`,
  `/penpot-paste-image-fill/index.html?theme=${penpot.theme}&v=${PLUGIN_VERSION}`,
  {
    width: 320,
    height: 360,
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

function placeMoveableImageOnTop(target, imageData, name) {
  const existingFills = Array.isArray(target.fills) ? target.fills : [];
  const fillCount = existingFills.length;

  // If user selected a moveable image already inside a Mask Group, stack the new image on top inside that same mask
  if (target.parent && target.parent.type === 'group' && target.parent.isMask()) {
    const maskGroup = target.parent;
    const maskShape = maskGroup.children[0] || target;
    const imgRect = createCoveredImageRect(imageData, maskShape, name);
    maskGroup.appendChild(imgRect);
    return { node: imgRect, fillCount };
  }

  const imgRect = createCoveredImageRect(imageData, target, name);

  // Board: preserve all board fills, clip content, and place moveable image on top of fills (and any prior images)
  if (target.type === 'board') {
    target.clipContent = true;
    const ox = Math.round((target.width - imgRect.width) / 2);
    const oy = Math.round((target.height - imgRect.height) / 2);

    // Find insertion index: on top of existing image layers, below foreground text/UI overlays
    let insertIdx = 0;
    const kids = target.children || [];
    for (let i = 0; i < kids.length; i++) {
      const k = kids[i];
      const isImgLayer =
        Array.isArray(k.fills) && k.fills.some((f) => f.fillImage);
      if (isImgLayer) {
        insertIdx = i + 1;
      } else {
        break;
      }
    }

    target.insertChild(insertIdx, imgRect);

    if (target.flex || target.grid) {
      if (imgRect.layoutChild) {
        imgRect.layoutChild.absolute = true;
      }
    }
    imgRect.x = target.x + ox;
    imgRect.y = target.y + oy;

    return { node: imgRect, fillCount };
  }

  // Non-board shape (Rectangle, Ellipse, Path, etc.):
  // Preserve all existing fills on target and wrap in a Mask Group with the moveable image on top
  const maskGroup = penpot.group([target, imgRect]);
  if (maskGroup) {
    maskGroup.name = `${target.name} (Image Mask)`;
    maskGroup.makeMask();
  }
  return { node: imgRect, fillCount };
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

      const placedNodes = [];
      let totalExistingFills = 0;
      for (const shape of sel) {
        const res = placeMoveableImageOnTop(
          shape,
          imageData,
          msg.name || 'Pasted Image'
        );
        if (res && res.node) {
          placedNodes.push(res.node);
          totalExistingFills += res.fillCount;
        }
      }

      if (placedNodes.length > 0) {
        penpot.selection = placedNodes;
      }

      const fillNote =
        totalExistingFills > 0
          ? ` (kept ${totalExistingFills} existing fill${totalExistingFills === 1 ? '' : 's'})`
          : '';

      penpot.ui.sendMessage({
        type: 'status',
        ok: true,
        text: `Placed moveable image on top in ${placedNodes.length} shape${placedNodes.length === 1 ? '' : 's'}${fillNote} — drag to pan/resize!`,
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

  // 2. Transfer an already-pasted Penpot image onto target shape(s)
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
    const placedNodes = [];
    let totalExistingFills = 0;
    for (const target of targets) {
      const res = placeMoveableImageOnTop(
        target,
        imgFill.fillImage,
        source.name || 'Transferred Image'
      );
      if (res && res.node) {
        placedNodes.push(res.node);
        totalExistingFills += res.fillCount;
      }
    }

    if (msg.deleteSource) {
      source.remove();
    }

    if (placedNodes.length > 0) {
      penpot.selection = placedNodes;
    }

    penpot.ui.sendMessage({
      type: 'status',
      ok: true,
      text: `Placed moveable image on top in ${placedNodes.length} shape${placedNodes.length === 1 ? '' : 's'} (kept ${totalExistingFills} existing fill${totalExistingFills === 1 ? '' : 's'})!`,
    });
  }
});
