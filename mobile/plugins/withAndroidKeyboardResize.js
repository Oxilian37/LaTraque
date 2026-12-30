// Rétablit le redimensionnement de la fenêtre Android quand le clavier s'ouvre.
// Avec l'affichage bord à bord imposé par Expo, `adjustResize` ne réduit plus la fenêtre :
// le clavier recouvre l'app. Ce plugin réserve la hauteur du clavier sous la vue racine,
// directement côté natif, sans dépendre des événements clavier de React Native.
const { withMainActivity } = require('expo/config-plugins');

const MARK = '// la-traque: keyboard resize';

const METHOD = `
  ${MARK}
  private fun resizeAboveKeyboard() {
    val content = findViewById<android.view.View>(android.R.id.content) ?: return
    val location = IntArray(2)
    val apply = {
      val root = content.rootView
      val insets = androidx.core.view.ViewCompat.getRootWindowInsets(root)
      if (insets != null && content.height > 0) {
        val ime = insets.getInsets(androidx.core.view.WindowInsetsCompat.Type.ime()).bottom
        content.getLocationInWindow(location)
        // Espace déjà laissé sous la vue par le système.
        val below = (root.height - (location[1] + content.height)).coerceAtLeast(0)
        val padding = (ime - below).coerceAtLeast(0)
        if (content.paddingBottom != padding) {
          content.setPadding(content.paddingLeft, content.paddingTop, content.paddingRight, padding)
        }
      }
    }
    androidx.core.view.ViewCompat.setOnApplyWindowInsetsListener(content) { view, insets ->
      apply()
      androidx.core.view.ViewCompat.onApplyWindowInsets(view, insets)
    }
    content.viewTreeObserver.addOnGlobalLayoutListener { apply() }
    androidx.core.view.ViewCompat.requestApplyInsets(content)
  }
`;

function patch(src) {
  if (src.includes(MARK)) return src;
  const anchor = /super\.onCreate\([^)]*\);?/;
  const end = src.lastIndexOf('}');
  if (!anchor.test(src) || end < 0) throw new Error('withAndroidKeyboardResize : MainActivity inattendu');
  const out = src.slice(0, end) + METHOD + src.slice(end);
  return out.replace(anchor, (m) => `${m}\n    resizeAboveKeyboard()`);
}

module.exports = function withAndroidKeyboardResize(config) {
  return withMainActivity(config, (c) => {
    if (c.modResults.language !== 'kt') throw new Error('withAndroidKeyboardResize : MainActivity Kotlin attendu');
    c.modResults.contents = patch(c.modResults.contents);
    return c;
  });
};
