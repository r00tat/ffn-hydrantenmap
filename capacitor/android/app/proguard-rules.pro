# Eigene R8-Regeln der Einsatzkarte (siehe docs/build-und-toolchain.md,
# Abschnitt „R8 im Release-Build").
#
# Nicht nötig, weil schon anderswo geregelt:
# - Capacitor-Plugins (auch AppPermissionsPlugin, RadiacodeNotificationPlugin):
#   consumer rules von capacitor-android behalten jede Klasse, die von
#   com.getcapacitor.Plugin erbt, samt @PluginMethod-Methoden.
# - @JavascriptInterface-Methoden der Bridge: proguard-android-optimize.txt.
# - Firebase/Play Services: liefern eigene consumer rules mit.
# - Firestore: die nativen Schreibpfade übergeben Maps, keine POJOs —
#   es gibt keine Klassen, die per Reflection (de)serialisiert werden.

# Capacitor liest @CapacitorPlugin (Name, @Permission-Aliase),
# @PermissionCallback und @ActivityCallback zur Laufzeit per Reflection.
# Die consumer rules von capacitor-android behalten nur die annotierten
# Plugin-Klassen, nicht die Annotationstypen — R8 im Full Mode entfernt sie
# dann samt der Annotation an der Klasse, getPluginAnnotation() liefert null
# und jede Berechtigungsanfrage stürzt mit einer NullPointerException ab.
-keepattributes RuntimeVisibleAnnotations,RuntimeVisibleParameterAnnotations,AnnotationDefault
-keep @interface com.getcapacitor.annotation.** { *; }
-keep @interface com.getcapacitor.PluginMethod { *; }
-keep @interface com.getcapacitor.NativePlugin { *; }

# @capacitor-firebase/authentication bindet das Facebook-SDK nur als
# compileOnly ein (rgcfaIncludeFacebook ist aus). Der FacebookAuthProviderHandler
# wird nie erzeugt, weil capacitor.config.ts nur 'google.com' als Provider
# nennt — die fehlenden Klassen sind also zur Laufzeit nie gefragt.
-dontwarn com.facebook.**

# Lesbare Stacktraces in Crashlytics: Zeilennummern behalten, Dateinamen
# vereinheitlichen. Die Zuordnung zu den Originalnamen leistet die
# Mapping-Datei, die das Crashlytics-Gradle-Plugin hochlädt.
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile

# Eigene Exceptions mit Klassennamen behalten, damit Crashlytics sie
# gruppieren kann (Empfehlung von Firebase).
-keep public class * extends java.lang.Exception
