# Cộng tác thời gian thực — Design

**Ngày:** 29/11/2026
**Trạng thái:** đã duyệt 29/11/2026 (toàn bộ đề xuất mặc định D1–D7). Phase A đã làm (xem ghi chú §5.2); Phase B đã làm (xem §6.7); Phase C đã làm (xem §8.1)
**Tham chiếu:** [ARCHITECTURE.md](../../../ARCHITECTURE.md) · [ROADMAP.md](../../../ROADMAP.md) · [Preflight design](./2026-10-11-submission-preflight-design.md)

---

## 0. Cần chủ dự án quyết định

Đã chốt 29/11/2026: **dùng toàn bộ đề xuất in đậm**.

| # | Câu hỏi | Đề xuất |
|---|---|---|
| D1 | Số người cộng tác tối đa mỗi bài theo gói | **Free 2 · Pro 10 · Team không giới hạn (mềm 50)** |
| D2 | Ai trả hạn mức AI khi người cộng tác dùng Dico? | **Người đang dùng** (không phải chủ bài) |
| D3 | Người có quyền `commenter` có được dùng Dico (chỉ hỏi, không sửa) không? | **Có, chỉ chat read-only, tính vào hạn mức của họ** |
| D4 | Mời bằng email, hay cả link mời có sẵn vai trò? | **Chỉ email** ở giai đoạn đầu (link có vai trò dễ bị chuyển tiếp) |
| D5 | Link chia sẻ công khai hiện tại (snapshot chỉ đọc) có giữ không? | **Giữ**, tách hẳn khỏi luồng cộng tác |
| D6 | Thư viện CRDT phía server | **`pycrdt` 0.14 + `pycrdt-websocket` 0.16** (MIT, tương thích Yjs); client `y-websocket` 3.x + `y-protocols` 1.x (MIT) — đều qua license gate (cấm GPL/AGPL) |
| D7 | Thứ tự làm | **Phase A → B → C** như §10; mỗi phase một PR |

---

## 1. Hiện trạng (đọc từ code ngày 29/11/2026)

| Thành phần | Hiện tại | Vấn đề |
|---|---|---|
| Quyền truy cập | `paper_service.get_paper(db, user_id, paper_id)` lọc `Paper.user_id == user_id` (~21 chỗ gọi: `routes.py`, `agent_deps.py`, `review_routes.py`, `ai_disclosure_routes.py`, `paper_routes.py`, `share_service.py`) | Chỉ có **chủ bài**, không có khái niệm người cộng tác |
| Live sync | `WS /ws/share/{token}` (`share_routes.py`, `share_room.py`) chỉ cho **chủ bài**; server **chỉ relay**, giữ lịch sử update trong RAM, xóa khi > 8 MB | Không có người thứ hai để đồng bộ; mất lịch sử → người vào sau tự seed từ nội dung của mình → **lệch nội dung** |
| Client sync | `useYjsShareSync` (`frontend/src/lib/use-yjs-share-sync.ts`) dùng **một** `Y.Text("latex")` gắn với **file đang mở** | Đổi file đang mở là đẩy nội dung file khác vào cùng `Y.Text`; mỗi lần gõ thì **xóa toàn bộ rồi chèn lại** (`ytext.delete(0, len); ytext.insert(0, latex)`) nên hai người gõ cùng lúc sẽ **đè nhau** — CRDT không có tác dụng |
| Lưu | `updatePaper` gộp PATCH (`papers-api.ts`), server gộp `metadata.files` theo path (`paper_service._merge_files`) | **Last-writer-wins theo file**: hai người lưu cùng file thì bản sau thắng |
| AI Human Gate | Pending edit nằm trong state của từng client, kiểm tra stale bằng `sourceFingerprint` + offset tuyệt đối (`pending-edit-utils.ts`) | Khi người khác đang gõ, fingerprint luôn đổi → edit luôn bị coi là cũ |
| Hạn mức AI | `enforce_llm_quota_for_paper` tính cho **chủ bài** (`resolve_paper_user_id`) | Người cộng tác dùng AI sẽ trừ hạn mức của chủ bài |
| Chat Dico | `metadata.chat_threads` một danh sách chung, lưu qua PATCH | Hai người chat cùng lúc thì ghi đè nhau |
| Triển khai | Một tiến trình `uvicorn` (Dockerfile, không `--workers`) | Room trong RAM chạy được; scale ngang sau này cần sticky routing hoặc Redis |

Kết luận: không vá được `useYjsShareSync`. Cần (1) mô hình quyền, (2) Y.Doc theo **bài** với một `Y.Text` cho **mỗi file**, có server giữ và lưu trạng thái, (3) binding editor theo **diff nhỏ nhất**, (4) neo pending edit theo vị trí tương đối.

---

## 2. Mục tiêu và ngoài phạm vi

**Mục tiêu**
- Chủ bài mời người khác bằng email với vai trò `editor` / `commenter` / `viewer`; thu hồi bất kỳ lúc nào.
- Nhiều người sửa cùng lúc mọi file `.tex` / `.bib` / `.sty`… của bài, không mất chữ của ai.
- Thấy ai đang online, đang ở file nào, con trỏ / vùng chọn của họ.
- AI Human Gate vẫn đúng: không edit nào tự áp, Accept áp đúng chỗ dù người khác đang gõ.
- Hạn mức AI, audit log, AI disclosure ghi đúng **người thực hiện**.

**Ngoài phạm vi (giai đoạn này)**
- Bình luận có ngữ cảnh (comment threads) — chỉ thiết kế chỗ lưu (§8), làm sau.
- Làm việc offline lâu (IndexedDB) — `y-indexeddb` có thể thêm sau.
- Scale nhiều tiến trình / nhiều máy (§6.6).
- Track changes kiểu Word.

---

## 3. Vai trò và quyền

| Hành động | owner | editor | commenter | viewer |
|---|:-:|:-:|:-:|:-:|
| Xem bài, PDF, outline | ✅ | ✅ | ✅ | ✅ |
| Sửa nội dung file, upload asset | ✅ | ✅ | — | — |
| Compile | ✅ | ✅ | ✅ | ✅ |
| Dico: chat hỏi (read-only) | ✅ | ✅ | D3 | — |
| Dico: đề xuất sửa + Accept/Reject | ✅ | ✅ | — | — |
| Preflight, Research, Citations (đọc) | ✅ | ✅ | ✅ | ✅ |
| Thêm vào `.bib`, chèn trích dẫn (qua diff) | ✅ | ✅ | — | — |
| Export / tải PDF, zip nguồn | ✅ | ✅ | ✅ | ✅ |
| Mời / đổi vai trò / thu hồi | ✅ | — | — | — |
| Bật/tắt link công khai, xóa bài, đổi tên | ✅ | — | — | — |

Quyền được kiểm **ở server** cho cả REST lẫn WebSocket; UI chỉ ẩn nút cho dễ dùng.

---

## 4. Mô hình dữ liệu (Prisma là nguồn, SQLAlchemy mirror trong `src/db/models.py`)

```prisma
enum CollaboratorRole {
  EDITOR
  COMMENTER
  VIEWER
}

model PaperCollaborator {
  id        String           @id @default(uuid()) @db.Uuid
  paperId   String           @map("paper_id") @db.Uuid
  userId    String           @map("user_id") @db.Uuid
  role      CollaboratorRole
  invitedBy String?          @map("invited_by") @db.Uuid
  createdAt DateTime         @default(now()) @map("created_at")

  paper Paper @relation(fields: [paperId], references: [id], onDelete: Cascade)
  user  User  @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([paperId, userId])
  @@index([userId])
  @@map("paper_collaborators")
}

model PaperInvite {
  id         String           @id @default(uuid()) @db.Uuid
  paperId    String           @map("paper_id") @db.Uuid
  email      String           // lower-case
  role       CollaboratorRole
  tokenHash  String           @unique @map("token_hash") // sha256, token chỉ nằm trong email
  invitedBy  String           @map("invited_by") @db.Uuid
  expiresAt  DateTime         @map("expires_at")          // 7 ngày
  acceptedAt DateTime?        @map("accepted_at")
  createdAt  DateTime         @default(now()) @map("created_at")

  paper Paper @relation(fields: [paperId], references: [id], onDelete: Cascade)

  @@index([paperId])
  @@index([email])
  @@map("paper_invites")
}

model PaperYDoc {
  paperId   String   @id @map("paper_id") @db.Uuid
  state     Bytes    // Y.encodeStateAsUpdate của cả bài
  version   Int      @default(0)
  updatedAt DateTime @updatedAt @map("updated_at")

  paper Paper @relation(fields: [paperId], references: [id], onDelete: Cascade)
  @@map("paper_ydocs")
}
```

- Chủ bài vẫn là `Paper.userId` — không có dòng `OWNER` trong bảng để tránh hai nguồn sự thật.
- Phase A thêm `Paper.version` (khóa lạc quan); `PaperYDoc` tạo ở Phase B (migration `20261129180000_paper_ydocs`).
- `AuditActionType` thêm: `COLLABORATOR_INVITED`, `COLLABORATOR_JOINED`, `COLLABORATOR_ROLE_CHANGED`, `COLLABORATOR_REMOVED`.
- Migration: một migration Prisma, kiểm bằng `migrate deploy` + `migrate diff --exit-code` trên Postgres 16 như CI đang làm; SQLite dev dùng `init_db()`.

---

## 5. Kiểm quyền

### 5.1 Một hàm trung tâm

```python
# src/services/paper_access.py
Role = Literal["owner", "editor", "commenter", "viewer"]
RANK = {"viewer": 0, "commenter": 1, "editor": 2, "owner": 3}

def paper_role(db, user_id, paper_id) -> Role | None: ...
def require_paper_role(db, user_id, paper_id, minimum: Role) -> Paper:  # 404 nếu không có quyền gì, 403 nếu thấp hơn
```

- 404 (không phải 403) khi người dùng không có quyền gì với bài, để không lộ bài tồn tại (chống IDOR enumeration).
- Thay toàn bộ ~21 chỗ gọi `get_paper` / `assert_paper_session_access` theo bảng §3. `get_paper` giữ cho các thao tác chỉ chủ bài (đổi tên, xóa, quản lý người cộng tác).
- **Test ma trận quyền**: mỗi route × mỗi vai trò × (có quyền / không quyền), sinh bằng `pytest.mark.parametrize` — đây là test quan trọng nhất của Phase A.

### 5.2 Mời

- `POST /papers/{id}/collaborators/invites` `{email, role}` (owner). **Khi làm Phase A đã đổi:** mọi lời mời đều tạo `PaperInvite` và gửi link `/invite/{token}`, kể cả khi email đã có tài khoản — người được mời phải tự chấp nhận. Vừa chống dò email, vừa không ai bị thêm vào bài khi chưa đồng ý.
- Trả lời **giống nhau** dù email có tài khoản hay không (chống dò email).
- `POST /invites/{token}/accept` (đã đăng nhập, email khớp không phân biệt hoa thường) → tạo `PaperCollaborator`, đánh dấu `acceptedAt`.
- `PATCH /papers/{id}/collaborators/{user_id}` đổi vai trò, `DELETE` thu hồi → server **đóng ngay** WebSocket của người đó (§6.4).
- `GET /papers` trả thêm bài "được chia sẻ với tôi" kèm `role`; trang Projects có tab "Được chia sẻ".
- Giới hạn số người theo gói (D1) kiểm khi mời.

---

## 6. Đồng bộ thời gian thực

### 6.1 Cấu trúc Y.Doc (một doc cho mỗi bài)

```
Y.Doc (paper)
├── files: Y.Map<path, Y.Text>     // mọi file văn bản của project
├── meta:  Y.Map                   // mainFile, compiler (thay cho PATCH khi đang cộng tác)
└── comments: Y.Array              // để dành cho Phase C (§8)
```

Asset nhị phân (hình, PDF) vẫn đi REST upload như hiện tại; chỉ danh sách path đồng bộ.

### 6.2 Giao thức

- Endpoint mới `WS /ws/papers/{paper_id}`, xác thực bằng subprotocol `["edico-collab", "bearer.<jwt>"]` (cùng cách `bearer_from_subprotocols` đang dùng).
- Dùng **giao thức chuẩn y-websocket** (sync step 1/2 + update + awareness) để client dùng thẳng `y-websocket` `WebsocketProvider` và `y-protocols/awareness`, server dùng `pycrdt-websocket` với một `YStore` tự viết lưu vào `PaperYDoc`.
- **Viewer/commenter: server bỏ mọi message update** (chỉ nhận awareness) — không tin UI.
- Giới hạn: message ≤ 1 MB, doc ≤ 10 MB, tối đa người/room theo D1, rate limit update/giây/người.
- Đóng với mã riêng: 4401 chưa đăng nhập, 4403 không đủ quyền / bị thu hồi, 4413 doc quá lớn, 4429 room đầy.

### 6.3 Lưu và đồng bộ với REST hiện có

- Server giữ Y.Doc của room đang mở trong RAM, **ghi `PaperYDoc` debounce 2 giây** và khi người cuối rời room.
- **Materialize**: cứ 10 giây (và khi room trống) server ghi nội dung `files` ra `metadata.files` + `raw_latex` như bây giờ, nên compile, Preflight, Research, Export, `GET /papers` không phải đổi.
- **Khi bài có người cộng tác** (`PaperCollaborator` tồn tại): client **không** gửi `files`/`latex` trong PATCH nữa (chỉ metadata khác); server trả **409** nếu nhận PATCH nội dung file cho bài đang cộng tác. Bài một người **giữ nguyên cách lưu hiện tại** → không rủi ro hồi quy cho người dùng hiện có.
- Lần đầu bật cộng tác: server seed Y.Doc từ `metadata.files` hiện tại (server làm, không để client seed → hết lỗi "người vào sau seed từ bản của mình").
- `metadata` khác (preflight_profile, target_venue, research_snapshot…) vẫn đi PATCH; chat chuyển sang theo từng người (§7.3).

### 6.4 Thu hồi và đổi vai trò

Room giữ `user_id → set[WebSocket]`. Khi `DELETE`/`PATCH` collaborator: đóng socket (4403) hoặc hạ quyền ngay (viewer thì từ chối update). Kiểm lại quyền mỗi 60 giây cho chắc khi token hết hạn.

### 6.5 Binding editor (textarea `LatexEditor`)

- Bỏ `useYjsShareSync`. Hook mới `useCollabFile(path)`: mỗi thay đổi của textarea → tính **diff nhỏ nhất** (prefix/suffix chung) → `ytext.delete(i, n)` + `ytext.insert(i, s)` trong một transaction có `origin = local`.
- Thay đổi từ xa → cập nhật textarea và **giữ vị trí con trỏ** bằng `Y.RelativePosition`.
- Undo/redo: `Y.UndoManager` chỉ theo dõi `origin = local` (thay `use-latex-history` cho bài cộng tác) → Ctrl+Z không hoàn tác chữ của người khác.
- IME (gõ tiếng Việt Telex/VNI): chỉ đẩy diff khi `compositionend`, tránh gửi ký tự trung gian.

### 6.7 Ghi chú khi làm Phase B (khác so với thiết kế ở trên)

- **Endpoint** là `WS /api/v1/ws/collab/{paper_id}` (không phải `/ws/papers/...`), subprotocol `["edico-collab", "bearer.<jwt>"]`. Mã đóng: 4401, 4403, 4404 (bài không tồn tại hoặc không có vai trò), 4413, 4429, 1003 (message hỏng).
- **Không dùng `pycrdt-websocket`**: room tự viết trên `pycrdt` (`src/services/collab_room.py`, khoảng 300 dòng) nói đúng giao thức y-websocket. Lý do: cần chặn update theo vai trò, đóng socket khi thu hồi và ghi ngược ra `metadata.files` — viết thẳng gọn hơn bọc `YRoom` + `YStore`.
- **Lưu**: debounce 2 giây sau mỗi thay đổi và khi người cuối rời room; mỗi lần lưu ghi cả `PaperYDoc.state` lẫn `metadata.files` + `raw_latex` (tăng `version` chỉ khi nội dung đổi). Không có vòng materialize 10 giây riêng.
- **Seed lại**: `PaperYDoc.version` lưu `Paper.version` lúc ghi. Nếu bài bị sửa ngoài room (PATCH khi không ai đang sửa trực tiếp), version lệch → room seed lại từ `metadata.files`.
- **409 `paper_live`** chỉ khi room của bài đang mở (có người đang kết nối), không phải mọi bài có cộng tác viên. Client không gửi nội dung qua PATCH khi đang live.
- **Client**: `useCollabSync` (thay cho `useCollabFile`) giữ một `Y.Doc` cho cả bài. Gõ phím được đẩy vào Y đồng bộ trong change handler (diff nhỏ nhất, `frontend/src/lib/collab/text-diff.ts`); thay đổi từ xa giữ con trỏ bằng cách biến đổi vị trí qua delta (không dùng `Y.RelativePosition`). Undo/redo dùng `Y.UndoManager` theo origin cục bộ.
- `useYjsShareSync` **vẫn giữ** cho link chia sẻ công khai (người xem ẩn danh); khi bài đang live nó chỉ đẩy đi, không nhận về.
- Ba việc còn lại sau Phase B (IME, rate limit, kiểm lại quyền mỗi 60 giây) đã làm ở Phase C, xem §8.1.

### 6.6 Scale

Một tiến trình hiện đủ (room trong RAM). Khi cần nhiều worker: sticky routing theo `paper_id` ở proxy, hoặc Redis pub/sub cho update (đều tương thích thiết kế này). Ngoài phạm vi.

---

## 7. AI và Human Gate khi nhiều người cùng sửa

### 7.1 Pending edit neo theo vị trí tương đối

- Khi tạo pending edit (agent hoặc client: trích dẫn, `.bib`, skeleton…) cho bài cộng tác, lưu thêm `anchorStart` / `anchorEnd` = `Y.createRelativePositionFromTypeIndex` thay vì chỉ offset + fingerprint.
- Kiểm stale: đoạn giữa hai anchor **hiện tại** có còn bằng `originalText` không. Người khác gõ ở chỗ khác → edit vẫn hợp lệ; gõ đè đúng đoạn đó → stale → báo và đề nghị chạy lại.
- Accept = một Y transaction `origin = {user, "ai-accept", revisionId}` → người khác thấy thay đổi ngay; audit log ghi người Accept.
- Pending edit vẫn **riêng từng người** (người khác không thấy đề xuất của tôi cho tới khi tôi Accept). Đây vẫn là Human Gate: Accept là hành động của người, không phải AI.

### 7.2 Ai được làm gì

Chỉ owner/editor được nhận đề xuất sửa và Accept. Commenter (nếu D3 = có) chỉ chat hỏi.

### 7.3 Chat Dico theo từng người

`metadata.chat_threads` đổi thành `metadata.chat_threads_by_user[user_id]` (migrate dữ liệu cũ vào chủ bài). Không còn ghi đè chat của nhau.

### 7.4 Hạn mức và AI disclosure

- `enforce_llm_quota_for_paper` tính cho **người gọi** (D2), không phải chủ bài.
- AI Contribution Report (`ai_disclosure.py`) gộp theo bài nhưng liệt kê theo người.

---

## 8. Presence và (sau này) bình luận

- Awareness state: `{user: {id, name, color}, file, selection: {anchor, head}}` (RelativePosition).
- UI: avatar người online trên toolbar; chấm màu cạnh file trong cây file; caret + vùng chọn màu trong textarea (tái dùng cách tính tọa độ của `editor-selection-anchor.ts` cho lớp overlay).
- Bình luận (Phase C): phần tử trong `comments: Y.Array` `{id, author, anchorStart, anchorEnd, text, resolved, replies}` — cùng cơ chế neo như §7.1.

---

### 8.1 Ghi chú khi làm Phase C (khác so với thiết kế ở trên)

- **Con trỏ và vùng chọn**: awareness có thêm `cursor: {file, anchor, head}` (RelativePosition JSON). Bên nhận giải ra vị trí tuyệt đối sau mỗi thay đổi và vẽ lớp phủ trong lớp highlight của editor (`frontend/src/lib/editor-marks.ts` cắt theo dòng, `latex-code-editor.tsx` đo bằng probe sẵn có). Con trỏ của chính mình sau thay đổi từ xa được đặt lại trong `useLayoutEffect` khi React đã ghi text mới vào textarea (đặt trong `requestAnimationFrame` như Phase B có lúc chạy trước khi React ghi `value`, làm con trỏ nhảy về cuối file).
- **Pending edit**: không lưu `anchorStart/anchorEnd` trong edit mà **rebase**: mỗi thay đổi của một file (của ai cũng vậy) dời khoảng chọn của các pending edit và inline suggestion qua delta Yjs (`frontend/src/lib/collab/rebase-edits.ts`), cùng kết quả như RelativePosition. Đoạn được thay còn nguyên thì fingerprint được làm mới, nên edit vẫn Accept được; có người sửa vào chính đoạn đó thì edit thành stale. Edit cả tài liệu (`apply_mode: document`) được thu về một thay thế nhỏ nhất (`exact`) ngay lần đổi đầu tiên, nên gõ chỗ khác không làm nó stale. Accept vẫn đi qua đường cũ (state → đồng bộ vào Y với origin local); audit vẫn là `reportRevisionAction` (người Accept).
- **Bình luận**: lưu ở **bảng `paper_comments`** (REST `GET/POST /papers/{id}/comments`, `PATCH/DELETE /papers/{id}/comments/{cid}`), không phải `comments: Y.Array`. Lý do: commenter không được ghi vào Y.Doc (server bỏ mọi update của họ), và kiểm quyền từng bình luận (người viết sửa, người viết hoặc editor đánh dấu xong, người viết hoặc owner xóa) dễ làm đúng ở REST. Neo là RelativePosition JSON do client tạo (server coi là chuỗi mờ, tối đa 512 ký tự); `quote` dùng để tìm lại đoạn khi không live. Sau mỗi thay đổi server gửi message loại 100 cho room, client tải lại danh sách (và tải lại khi kết nối lại). Một cấp trả lời; tối đa 2.000 bình luận/bài.
- **IME**: giữa `compositionstart` và `compositionend` không đẩy gì vào Y và hoãn thay đổi từ xa của file đang mở; khi ghép xong, thay thế nhỏ nhất của từ vừa gõ được dời qua các delta đã đến rồi áp vào Y.
- **Rate limit**: mỗi socket 300 message dồn, nạp lại 50/giây; quá thì đóng 4429 (client tự nối lại và đồng bộ lại, không bỏ một update lẻ vì sẽ làm lệch doc).
- **Kiểm lại quyền**: room kiểm mỗi 60 giây vai trò hiện tại của từng người và `exp` của token; mất quyền → 4403, token hết hạn → 4401, đổi vai trò → áp dụng ngay cho message tiếp theo.
- **Đề xuất sửa** (01/12): bình luận gốc có thể mang `suggestion` (cột `paper_comments.suggestion`, TEXT, null = bình luận thường, "" = xóa đoạn; tối đa 20.000 ký tự; cần `quote`; không có trên trả lời; chỉ người viết sửa được). Áp dụng tạo pending edit `comment-suggestion-<id>` (exact, khoảng lấy từ neo khi live, nếu không thì tìm `quote`; đoạn khác `quote` thì báo không áp được); Accept edit đó thì thread được resolve (`AcceptedEditState.editIds`).
- **Mobile và cây file** (làm sau Phase C, 01/12): bảng Tools của mobile có tab Bình luận; editor mobile vẽ con trỏ, vùng chọn và đoạn được bình luận như desktop, thanh chọn văn bản theo vai trò (commenter và viewer chỉ thấy Bình luận, không có pending edit); header mobile hiện trạng thái live và avatar. Cây file hiện chấm màu của người đang mở từng file và số thread chưa xong (`frontend/src/lib/collab/file-activity.ts`); thư mục đang gập cộng dồn các file bên trong.

## 9. Bảo mật — kiểm tra trước khi merge mỗi phase

- IDOR: test ma trận quyền (§5.1) cho mọi route có `paper_id` hoặc `session_id`.
- WebSocket: xác thực ở handshake, kiểm quyền server-side cho từng loại message, đóng socket khi thu hồi.
- Invite: token ngẫu nhiên 32 byte, chỉ lưu hash, hết hạn 7 ngày, dùng một lần, email phải khớp.
- Không lộ email người khác ngoài danh sách cộng tác của bài mình có quyền xem.
- Giới hạn kích thước/tần suất như §6.2; regex mới phải bounded (CodeQL `py/polynomial-redos`).

---

## 10. Các phase

| Phase | Nội dung | Ra mắt được khi |
|---|---|---|
| **A — Quyền** | Bảng + migration; `paper_access.py`; thay ~21 chỗ kiểm quyền; mời/nhận/thu hồi/đổi vai trò; tab "Được chia sẻ"; hạn mức theo người gọi; chat theo người. Bài cộng tác lưu bằng PATCH nhưng có **khóa lạc quan** (`version` → 409 khi bản lưu cũ hơn) để không mất dữ liệu. | Test ma trận quyền xanh; hai tài khoản mở cùng bài, viewer không sửa được, editor lưu được, xung đột báo 409 |
| **B — Realtime** | `pycrdt-websocket` + `PaperYDoc` + materialize; `useCollabFile` (diff, giữ con trỏ, IME, UndoManager); avatar online; gỡ `useYjsShareSync` | Hai trình duyệt gõ cùng file cùng lúc, không mất chữ; tải lại trang thấy đúng; compile ra đúng nội dung |
| **C — Trải nghiệm** | Caret/vùng chọn màu; pending edit neo RelativePosition; bình luận | Accept edit đúng chỗ khi người khác đang gõ |

Ước lượng thô: A ~3–4 ngày, B ~4–6 ngày, C ~3–4 ngày (một người, gồm test).

---

## 11. Kiểm thử

- **Backend**: ma trận quyền; invite (hết hạn, sai email, dùng lại); WS (thiếu token 4401, viewer gửi update bị bỏ, thu hồi đóng socket, doc quá lớn 4413); hai doc `pycrdt` sửa đồng thời rồi hội tụ; `YStore` lưu và tải lại; materialize ra `metadata.files`.
- **Frontend (vitest)**: diff nhỏ nhất (gồm tiếng Việt có dấu, emoji, CRLF); giữ con trỏ khi có thay đổi từ xa; neo RelativePosition cho pending edit.
- **End-to-end**: hai phiên trình duyệt, hai tài khoản test, gõ xen kẽ cùng một dòng → nội dung cuối như nhau ở cả hai bên và trên server.
- **Migration**: `migrate deploy` + `migrate diff --exit-code` trên Postgres 16 (CI đã có job).
