import fs from "node:fs";
import path from "node:path";

const [inputPath, outputDir] = process.argv.slice(2);

if (!inputPath || !outputDir) {
  console.error("Usage: node scripts/recover-codex-chat.mjs <session.jsonl> <output-dir>");
  process.exit(1);
}

const mimeExtensions = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "audio/mpeg": "mp3",
  "audio/mp4": "m4a",
  "audio/ogg": "ogg",
  "audio/wav": "wav",
};

const rows = fs
  .readFileSync(inputPath, "utf8")
  .split("\n")
  .filter(Boolean)
  .map((line) => JSON.parse(line));

const visibleEvents = rows.filter(
  (row) =>
    row.type === "event_msg" &&
    (row.payload?.type === "user_message" || row.payload?.type === "agent_message"),
);

fs.mkdirSync(path.join(outputDir, "attachments"), { recursive: true });

const messages = [];
let attachmentNumber = 0;

for (const event of visibleEvents) {
  const isUser = event.payload.type === "user_message";
  const attachments = [];
  const embedded = [
    ...(event.payload.images ?? []),
    ...(event.payload.audio ?? []),
  ];

  for (const dataUri of embedded) {
    const match = /^data:([^;,]+);base64,(.*)$/s.exec(dataUri);
    if (!match) continue;

    attachmentNumber += 1;
    const [, mimeType, base64] = match;
    const extension = mimeExtensions[mimeType] ?? "bin";
    const fileName = `attachment-${String(attachmentNumber).padStart(2, "0")}.${extension}`;
    const relativePath = path.posix.join("attachments", fileName);
    fs.writeFileSync(path.join(outputDir, relativePath), Buffer.from(base64, "base64"));
    attachments.push({ mimeType, path: relativePath });
  }

  messages.push({
    timestamp: event.timestamp,
    role: isUser ? "user" : "assistant",
    phase: isUser ? null : (event.payload.phase ?? null),
    message: event.payload.message ?? "",
    attachments,
  });
}

const firstTimestamp = messages.at(0)?.timestamp ?? null;
const lastTimestamp = messages.at(-1)?.timestamp ?? null;
const userCount = messages.filter((message) => message.role === "user").length;
const assistantCount = messages.filter((message) => message.role === "assistant").length;

const markdown = [
  "# Восстановленный чат проекта PandaMesh",
  "",
  `- Период: ${firstTimestamp} — ${lastTimestamp}`,
  `- Сообщений пользователя: ${userCount}`,
  `- Видимых сообщений Codex: ${assistantCount}`,
  `- Вложений: ${attachmentNumber}`,
  "- Время указано в исходном формате ISO 8601 (UTC).",
  "- Экспорт содержит видимые сообщения чата; служебные события, вызовы инструментов и внутренние записи не включены.",
  "",
];

for (const item of messages) {
  const role =
    item.role === "user"
      ? "Пользователь"
      : item.phase === "commentary"
        ? "Codex · ход работы"
        : item.phase === "final_answer"
          ? "Codex · ответ"
          : "Codex";

  markdown.push("---", "", `## ${role} — ${item.timestamp}`, "", item.message.trimEnd(), "");

  for (const attachment of item.attachments) {
    if (attachment.mimeType.startsWith("image/")) {
      markdown.push(`![Вложение](${attachment.path})`, "");
    } else {
      markdown.push(`[Вложение](${attachment.path})`, "");
    }
  }
}

const exportData = {
  sourceSession: path.basename(inputPath),
  period: { from: firstTimestamp, to: lastTimestamp },
  counts: {
    user: userCount,
    assistant: assistantCount,
    total: messages.length,
    attachments: attachmentNumber,
  },
  messages,
};

fs.writeFileSync(path.join(outputDir, "chat.md"), `${markdown.join("\n")}\n`);
fs.writeFileSync(path.join(outputDir, "chat.json"), `${JSON.stringify(exportData, null, 2)}\n`);

console.log(
  JSON.stringify(
    {
      outputDir,
      period: exportData.period,
      counts: exportData.counts,
    },
    null,
    2,
  ),
);
