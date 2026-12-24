import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.makemeartist.besuite",
  appName: "MMA Suite",
  webDir: "www",
  server: {
    url: "https://besuite.makemeartist.com",
    cleartext: false,
    androidScheme: "https",
  },
  android: {
    allowMixedContent: false,
    backgroundColor: "#0c0a06",
  },
};

export default config;
