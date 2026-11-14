// Composite into the encoded video so the avatar is present in the exported MP4.
window.cameraLayout = function (width, height, cameraWidth, cameraHeight, settings) {
  const shortSide = Math.min(width, height);
  const radius = Math.round(shortSide * settings.size / 200), margin = Math.round(shortSide * 0.03);
  const crop = Math.min(cameraWidth, cameraHeight) / settings.zoom;
  return {
    radius, x: margin + radius + settings.x * (width - 2 * (margin + radius)),
    y: margin + radius + settings.y * (height - 2 * (margin + radius)), crop,
    sx: (cameraWidth - crop) / 2 * (1 - settings.panX),
    sy: (cameraHeight - crop) / 2 * (1 - settings.panY)
  };
};
window.createCameraComposition = async function (desktop, camera, fps, getSettings = () => ({ size: 22, zoom: 1, panX: 0, panY: 0, x: 1, y: 1 })) {
  const videos = [desktop, camera].map(stream => {
    const video = document.createElement('video');
    video.muted = true; video.playsInline = true; video.srcObject = stream;
    return video;
  });
  let timer, stream;
  function dispose() {
    clearInterval(timer);
    if (stream) stream.getTracks().forEach(track => track.stop());
    for (const video of videos) { video.pause(); video.srcObject = null; }
  }
  try {
    await Promise.all(videos.map(video => video.play()));
    const [screenVideo, cameraVideo] = videos;
    const canvas = document.createElement('canvas');
    canvas.width = screenVideo.videoWidth; canvas.height = screenVideo.videoHeight;
    if (!canvas.width || !canvas.height || !cameraVideo.videoWidth) throw new Error('攝影機或畫面尚未就緒');
    const context = canvas.getContext('2d', { alpha: false });
    const shortSide = Math.min(canvas.width, canvas.height);
    function draw() {
      context.drawImage(screenVideo, 0, 0, canvas.width, canvas.height);
      const { radius, x, y, crop, sx, sy } = window.cameraLayout(canvas.width, canvas.height, cameraVideo.videoWidth, cameraVideo.videoHeight, getSettings());
      context.save();
      context.beginPath(); context.arc(x, y, radius, 0, Math.PI * 2); context.clip();
      context.drawImage(cameraVideo, sx, sy, crop, crop, x - radius, y - radius, radius * 2, radius * 2);
      context.restore();
      context.beginPath(); context.arc(x, y, radius, 0, Math.PI * 2);
      context.strokeStyle = '#ffffff'; context.lineWidth = Math.max(2, shortSide * 0.004); context.stroke();
    }
    draw();
    stream = canvas.captureStream(0);
    const track = stream.getVideoTracks()[0];
    track.requestFrame();
    timer = setInterval(() => { draw(); track.requestFrame(); }, 1000 / fps);
    return { stream, dispose };
  } catch (error) { dispose(); throw error; }
};
