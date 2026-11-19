import { varlockNextConfigPlugin } from "@varlock/nextjs-integration/plugin";

const withVarlock = varlockNextConfigPlugin();
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
    typedRoutes: true,
    reactCompiler: true,
    // @polar-sh/sdk lazily imports optional peers (ioredis, OpenTelemetry) that bundlers cannot resolve
    serverExternalPackages: ["@polar-sh/sdk"],
};

export default withVarlock(nextConfig);
