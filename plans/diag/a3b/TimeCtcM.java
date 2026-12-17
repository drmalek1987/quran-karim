// Times NvAsr.ctcM's work (Ctc.forced + score(-1) + score(i) per skipped word; group() excluded: done once per piece earlier) on cached piece log-probs.
// javac -d jbuild <repo>/android/src/com/quran/karim/Ctc.java TimeCtcM.java ; java -cp jbuild TimeCtcM <dir with forms.txt jobs.txt jobs.bin> <out.tsv>
import java.io.*; import java.nio.*; import java.nio.channels.*; import java.util.*;
public class TimeCtcM {
    static com.quran.karim.Ctc c;
    static long run(com.quran.karim.Ctc.Grp g, String[] w) {
        long t0 = System.nanoTime();
        boolean[] m = c.forced(g, w); float best = Float.NaN; float acc = 0;
        for (int i = 0; i < m.length; i++) { if (m[i]) continue; if (Float.isNaN(best)) best = c.score(g, w, -1); acc += best - c.score(g, w, i); }
        long t = System.nanoTime() - t0; if (acc == 12345.6f) System.out.print(""); return t;
    }
    public static void main(String[] a) throws Exception {
        BufferedReader f = new BufferedReader(new InputStreamReader(new FileInputStream(a[0] + "/forms.txt"), "UTF-8"));
        int V = Integer.parseInt(f.readLine().trim()); String[] forms = new String[V]; for (int i = 0; i < V; i++) forms[i] = f.readLine();
        c = new com.quran.karim.Ctc(forms);
        List<String[]> jobs = new ArrayList<String[]>(); BufferedReader jr = new BufferedReader(new InputStreamReader(new FileInputStream(a[0] + "/jobs.txt"), "UTF-8")); String ln;
        while ((ln = jr.readLine()) != null && ln.length() > 0) jobs.add(ln.split("\t", -1));
        FileChannel ch = new RandomAccessFile(a[0] + "/jobs.bin", "r").getChannel(); PrintWriter out = new PrintWriter(new OutputStreamWriter(new FileOutputStream(a[1]), "UTF-8"));
        List<com.quran.karim.Ctc.Grp> gs = new ArrayList<com.quran.karim.Ctc.Grp>();
        for (String[] j : jobs) {
            int T = Integer.parseInt(j[2]), W = Integer.parseInt(j[3]); long off = Long.parseLong(j[4]);
            ByteBuffer bb = ByteBuffer.allocate(T * W * 4).order(ByteOrder.LITTLE_ENDIAN); ch.read(bb, off); bb.flip(); FloatBuffer fb = bb.asFloatBuffer();
            float[][] lp = new float[T][W]; for (int t = 0; t < T; t++) fb.get(lp[t]); gs.add(c.group(lp));
        }
        for (int warm = 0; warm < 3; warm++) for (int k = 0; k < jobs.size(); k++) { String[] j = jobs.get(k); run(gs.get(k), j[7].split("\\|", -1)); run(gs.get(k), j[8].split("\\|", -1)); }
        for (int k = 0; k < jobs.size(); k++) {
            String[] j = jobs.get(k); String[] wb = j[7].split("\\|", -1), wB = j[8].split("\\|", -1); long[] tb = new long[7], tB = new long[7];
            for (int r = 0; r < 7; r++) { tb[r] = run(gs.get(k), wb); tB[r] = run(gs.get(k), wB); }
            Arrays.sort(tb); Arrays.sort(tB);
            out.println(j[0] + "\t" + j[1] + "\t" + j[2] + "\t" + j[5] + "\t" + j[6] + "\t" + wb.length + "\t" + wB.length + "\t" + tb[3] / 1e6 + "\t" + tB[3] / 1e6);
        }
        out.close();
    }
}
