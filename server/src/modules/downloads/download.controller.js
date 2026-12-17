import { ApiResponse } from "../../utils/ApiResponse.js";
import {
  cancelPendingOrActiveDownload,
  getUserDownloadHistory,
  getUserDownloadQuota,
  prepareAuthorizedDownloadFile,
  requestLessonDownload,
} from "./download.service.js";

export async function getDownloadQuota(req, res) {
  const quota = await getUserDownloadQuota(req.user._id);
  res.status(200).json(new ApiResponse(200, { quota }, "Download quota retrieved"));
}

export async function getDownloadHistory(req, res) {
  const result = await getUserDownloadHistory(req.user._id, req.query.limit);
  res.status(200).json(new ApiResponse(200, result, "Download history retrieved"));
}

export async function requestDownload(req, res) {
  const result = await requestLessonDownload({
    user: req.user,
    lessonId: req.params.lessonId,
  });

  res
    .status(result.isRetry ? 200 : 201)
    .json(new ApiResponse(result.isRetry ? 200 : 201, result, "Download authorized"));
}

export async function streamDownloadFile(req, res) {
  const downloadToken = req.query.token || req.get("x-download-token");
  const { fileName, fileSize, stream, markCompleted, markInterrupted, markFailed } =
    await prepareAuthorizedDownloadFile({
      user: req.user,
      downloadId: req.params.downloadId,
      downloadToken,
    });

  let settled = false;

  res.writeHead(200, {
    "Content-Type": "video/mp4",
    "Content-Length": fileSize,
    "Content-Disposition": `attachment; filename="${fileName}"`,
    "Cache-Control": "no-store",
  });

  res.on("finish", () => {
    settled = true;
    markCompleted().catch(() => {});
  });

  res.on("close", () => {
    if (!settled && !res.writableFinished) {
      settled = true;
      if (!stream.destroyed) {
        stream.destroy();
      }
      markInterrupted("Connection closed before download completed").catch(() => {});
    }
  });

  stream.on("error", () => {
    if (!settled) {
      settled = true;
      markFailed("Error reading video file during download").catch(() => {});
    }
    if (!res.headersSent) {
      res.status(500).end();
    } else {
      res.end();
    }
  });

  stream.pipe(res);
}

export async function cancelDownload(req, res) {
  const record = await cancelPendingOrActiveDownload({
    userId: req.user._id,
    downloadId: req.params.downloadId,
    reason: req.body?.reason,
  });

  res.status(200).json(new ApiResponse(200, { record }, "Download marked as interrupted"));
}
