// Original 12-bar C-major ensemble etude. Bar numbers are one-based.
// Concert pitches use scientific notation (C4 = middle C).
const changes = ['C', 'F', 'Dm', 'G', 'Em', 'Am', 'F', 'G', 'Dm', 'F', 'G', 'C'];
const voicings = {
  C: ['C2', 'G2', 'E4', 'G4'],
  F: ['F2', 'C3', 'A3', 'C4'],
  Dm: ['D2', 'A2', 'F4', 'A4'],
  G: ['G2', 'D3', 'B3', 'D4'],
  Em: ['E2', 'B2', 'G4', 'B4'],
  Am: ['A1', 'E2', 'C4', 'E4']
};
const vocal = [
  '온쉼표', '온쉼표', 'F4 A4 G4 F4', 'D4 · G4 ·',
  'G4 E4 B3 D4', 'C4 · E4 ·', 'A4 G4 F4 C4', 'D4 · B3 ·',
  'A3 D4 F4 E4', 'C4 F4 A4 G4', 'D4 G4 F4 D4', 'C4 · · ·'
];

export function drill(part, bar) {
  if (!Number.isInteger(bar) || bar < 1 || bar > changes.length) return '';
  const chord = changes[bar - 1];
  const [root, fifth, third, top] = voicings[chord];
  switch (part) {
    case '보컬':
      return bar <= 2 ? '네 박 쉼' : '라로 한 칸에 한 박 (·는 유지) | ' + vocal[bar - 1];
    case '기타 1':
      return bar === 12 ? 'C 코드 · 네 박 울리기' : chord + ' 코드 · 매 박 다운 스트로크';
    case '기타 2':
      if (bar < 9) return '네 박 쉼';
      if (bar === 12) return 'E4와 G4를 함께 네 박 울리기';
      return '한 음에 한 박 | ' + [third, top, third, top].join(' ');
    case '베이스':
      if (bar === 12) return 'C2 · 네 박 유지';
      return '한 음에 두 박 | ' + root + '  ' + fifth;
    case '드럼':
      if (bar === 12) return '첫 박에 킥과 크래시, 네 박 울리기';
      if (bar === 8) return '킥 1·3박, 스네어 2박, 4박에 탐 8분음표 두 번';
      return '하이햇 8분음표, 킥 1·3박, 스네어 2·4박';
    default:
      return '';
  }
}
