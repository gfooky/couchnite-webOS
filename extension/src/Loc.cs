using System;

namespace PlayniteWebOS
{
    /// <summary>
    /// Text shown on the PC follows Playnite's own language (English unless it is Portuguese).
    /// API error messages stay in English: the TV translates them by error code.
    /// </summary>
    internal static class Loc
    {
        public static bool Portuguese { get; private set; }

        public static void Init(string playniteLanguage)
        {
            Portuguese = !string.IsNullOrEmpty(playniteLanguage) &&
                         playniteLanguage.StartsWith("pt", StringComparison.OrdinalIgnoreCase);
        }

        public static string T(string english, string portuguese)
        {
            return Portuguese ? portuguese : english;
        }
    }
}
