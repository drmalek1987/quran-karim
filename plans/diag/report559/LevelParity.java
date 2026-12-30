// NvAsr.Level against level_parity.py: every line = the 16-bit samples' block rms values and speech flags of one session, and what Python expects.
package com.quran.karim;
import java.io.*; import java.nio.charset.StandardCharsets; import java.nio.file.*;
public class LevelParity {
    public static void main(String[] a) throws Exception {
        PrintStream o = new PrintStream(System.out, true, "UTF-8");
        for (String ln : Files.readAllLines(Paths.get(a[0]), StandardCharsets.UTF_8)) {
            NvAsr.Level l = new NvAsr.Level();
            if (ln.length() > 0) for (String x : ln.split(" ")) l.add(Double.parseDouble(x.substring(1)), x.charAt(0) == 's');
            o.println(l.json());
        }
    }
}
