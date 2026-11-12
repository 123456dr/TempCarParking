## 🎨 顏色宣告速查

**用現有變數**
```css
background-color: var(--surface);
color: var(--text);
```

| 變數 | 用途 |
|---|---|
| `--bg` | 整頁背景 |
| `--surface` | 卡片、輸入框背景 |
| `--text` | 主要文字 |
| `--text-muted` | 次要文字 |
| `--border` | 邊框、分隔線 |
| `--brand` | 強調色 |
| `--brand-text` | 強調色上的文字 |

**新增變數**（寫在 `global.css`，兩邊都要加）
```css
:root               { --xxx-bg: 淺色值; }
[data-theme="dark"] { --xxx-bg: 深色值; }
```

**規則**
- 背景和文字要**一起**用變數
- 有固定底色的按鈕可以寫死顏色
- 變數依**用途**命名，不要依顏色命名