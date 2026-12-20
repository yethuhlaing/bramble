import { varlockNextConfigPlugin } from "@varlock/nextjs-integration/plugin";

const withVarlock = varlockNextConfigPlugin();
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
    typedRoutes: true,
    reactCompiler: true,
    /**
     * The old doors. The Home is the Conversation now, so "new story" and
     * "new film" are the Home (the query — `situation`, `child`, `scenario`
     * — comes along), and a saved per-Conversation link opens the same
     * thread at its address under the Home.
     */
    async redirects() {
        return [
            { source: "/stories/new", destination: "/home", permanent: true },
            { source: "/films/new", destination: "/home", permanent: true },
            {
                source: "/stories/new/:conversationId",
                destination: "/home/:conversationId",
                permanent: true,
            },
            {
                source: "/films/new/:conversationId",
                destination: "/home/:conversationId",
                permanent: true,
            },
        ];
    },
    // @polar-sh/sdk lazily imports optional peers (ioredis, OpenTelemetry) that bundlers cannot resolve.
    // sharp and ffmpeg-static are native/binary packages the Film jobs (@bramble/film) load at runtime;
    // they are direct dependencies of this app so the externals resolve from here.
    serverExternalPackages: ["@polar-sh/sdk", "sharp", "ffmpeg-static"],
    // The Film's Ambience tracks are read from disk by the render job, so the
    // job endpoint's function must carry them (FM2, @bramble/film README).
    outputFileTracingIncludes: {
        "/api/inngest": ["../../packages/film/assets/ambience/**/*"],
    },
};

export default withVarlock(nextConfig);
