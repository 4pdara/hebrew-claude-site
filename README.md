<div dir="rtl">

# Hebrew-Claude

תוסף לדפדפן שמסדר את claude.ai לעברית: הממשק מתורגם, הפריסה מימין לשמאל, וקוד, לוגים ואנגלית נשארים משמאל לימין.

## מה יש כאן

- `extension/`: התוסף עצמו (Manifest V3, גרסה 0.1.14) ל-Chrome, ל-Edge ולשאר דפדפני Chromium.
- `userscript/hebrew-claude.user.js`: אותו מנוע כסקריפט אחד ל-Tampermonkey.
- `docs/`: אתר התדמית, שמתפרסם ב-GitHub Pages, עם קובצי ההורדה.

## התקנת התוסף

1. מורידים את התיקייה `extension` (או את קובץ ה-ZIP מאתר התדמית) ופותחים אותה.
2. פותחים `chrome://extensions` או `edge://extensions` ומדליקים מצב מפתח (Developer mode).
3. לוחצים Load unpacked ובוחרים את התיקייה `extension`.
4. פותחים את claude.ai או מרעננים אותו.

## התקנת הסקריפט ל-Tampermonkey

1. מתקינים את Tampermonkey. בכרום ובאדג' מדליקים מצב מפתח, ובפרטים של Tampermonkey מדליקים Allow User Scripts אם האפשרות מופיעה.
2. בלוח הבקרה של Tampermonkey בוחרים Utilities ואז Import from file, ובוחרים את `hebrew-claude.user.js`.
3. מרעננים את claude.ai.

## פרטיות

התוסף פועל רק ב-`https://claude.ai/*` ולא שולח שום מידע לשום מקום. בקשת הרשת היחידה שלו היא קריאה של קובצי העיצוב של האתר, רק מ-claude.ai או מ-anthropic.com, בלי עוגיות.

## זכויות

© 2026 Hebrew-Claude. כל הזכויות שמורות. פרויקט עצמאי, לא קשור ל-Anthropic.

</div>
