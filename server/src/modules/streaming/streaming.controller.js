import { getLessonSubtitleContent, prepareLessonVideoStream } from "./streaming.service.js";

export async function streamVideo(req, res) {
  const quality = typeof req.query.quality === "string" ? req.query.quality : null;
  const { statusCode, headers, stream } = await prepareLessonVideoStream(
    req.params.lessonId,
    req.headers.range,
    req.user._id,
    quality
  );

  res.writeHead(statusCode, headers);

  req.on("close", () => {
    if (!stream.destroyed) {
      stream.destroy();
    }
  });

  stream.on("error", () => {
    if (!res.headersSent) {
      res.status(500).end();
    } else {
      res.end();
    }
  });

  stream.pipe(res);
}

export async function streamSubtitle(req, res) {
  const vttContent = await getLessonSubtitleContent(
    req.params.lessonId,
    req.params.lang,
    req.user._id
  );

  res.setHeader("Content-Type", "text/vtt; charset=utf-8");
  res.setHeader("Cache-Control", "private, max-age=300");
  res.status(200).send(vttContent);
}
