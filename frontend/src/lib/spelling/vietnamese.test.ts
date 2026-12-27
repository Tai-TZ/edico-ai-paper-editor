import { describe, expect, it } from "vitest";

import { hasVietnameseMarks, isSyllable, nearSyllables } from "./vietnamese";

const RIGHT = `
  nghiên cứu này đề xuất một phương pháp mới để đánh giá chất lượng của mô hình ngôn ngữ lớn trên dữ liệu
  tiếng Việt kết quả cho thấy độ chính xác tăng đáng kể so với các phương pháp trước đây chúng tôi sử dụng
  quốc quyển quyết quý quỳnh quẹo quả quên quét quy quít giếng giết gì gìn giữ già giữa giường giặt giỏi
  yêu yên yết y ý ỉa ích ít im uống ướt ưu oan oái oẳn uyên uy uế ở ổn ưng ấm ắt êm ếch
  khuỷu khuya khuyên thuở thuế tuần xuất xoong boong loắt xoắn hoặc hoạch hoãn ngoằn ngoèo ngoe nguyễn nguyệt
  hoà hòa khoẻ khỏe thuỷ thủy hoá hóa toà tòa lý lí mỹ mĩ kỹ kĩ hy sỹ tỷ tỉ
  nghề nghĩ ngành ngã ghế ghi ghép gà gỗ kẻ kính kỳ ký cũng cả cờ đường được người nước tuyệt duyệt huýt
  trưởng sưởi rượu hươu bướu cừu lưỡi đuổi muỗi chuối muốn buồn buộc cuốc luộc`
  .trim()
  .split(/\s+/);

const WRONG = `
  nghành ngiên nge ngĩ ghà gế ka cẻ kông qốc đuợc đựơc nguơì hòan tòan thuât kêt biêt cac môt
  hoăc nhửng1 chúngg tiênǵ khôngg trưòng lươợng quýêt chuyen̂ iêu yế qyền pháph đươc thịêt`
  .trim()
  .split(/\s+/)
  .filter((word) => !/\d/.test(word));

describe("isSyllable", () => {
  it.each(RIGHT)("takes %s", (word) => {
    expect(isSyllable(word)).toBe(true);
    expect(isSyllable(word.normalize("NFD"))).toBe(true);
    expect(isSyllable(word.toUpperCase())).toBe(true);
  });

  it.each(WRONG)("refuses %s", (word) => {
    expect(isSyllable(word)).toBe(false);
  });
});

describe("hasVietnameseMarks", () => {
  it("knows them from the accents of other languages", () => {
    expect(["được", "ở", "đi", "tỷ"].every(hasVietnameseMarks)).toBe(true);
    expect(["café", "naïve", "über", "model", "año"].some(hasVietnameseMarks)).toBe(false);
  });
});

describe("nearSyllables", () => {
  const common = new Set(
    "ngành được người hoàn toàn thuật kết biết các một không nghiên nghĩ quốc trường lượng quyết hoặc yêu chúng".split(
      " ",
    ),
  );
  const near = (word: string) => nearSyllables(word, (one) => (common.has(one) ? 50 : 0));

  it.each([
    ["nghành", "ngành"],
    ["ngiên", "nghiên"],
    ["ngĩ", "nghĩ"],
    ["đuợc", "được"],
    ["đựơc", "được"],
    ["nguơì", "người"],
    ["hòan", "hoàn"],
    ["tòan", "toàn"],
    ["thuât", "thuật"],
    ["kêt", "kết"],
    ["biêt", "biết"],
    ["cac", "các"],
    ["môt", "một"],
    ["kông", "không"],
    ["qốc", "quốc"],
    ["trưòng", "trường"],
    ["lươợng", "lượng"],
    ["quýêt", "quyết"],
    ["hoăc", "hoặc"],
    ["iêu", "yêu"],
    ["chúngg", "chúng"],
  ])("for %s offers %s first", (wrong, right) => {
    expect(near(wrong)[0]).toBe(right);
  });
});
