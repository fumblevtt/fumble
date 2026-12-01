# syntax=docker/dockerfile:1
# fumblevtt as a single self-contained executable on a minimal image.
#
#   docker build -t fumblevtt .
#   docker run -p 30000:30000 -v fumblevtt-data:/data fumblevtt
#
# The client links drawback (`link:@drawback/*`); it is cloned from GitHub at DRAWBACK_REF
# (a branch, tag or commit), e.g. `--build-arg DRAWBACK_REF=v0.3.0`.
#
# Configure it with the same environment variables as development (PUBLIC_URL, ADMIN_EMAIL, …).
# The database, uploads and generated token secrets live in /data.

ARG BUN_VERSION=1.4.5

FROM oven/bun:${BUN_VERSION} AS build
WORKDIR /src

# drawback: install, build its packages and register them for `bun link`.
ARG DRAWBACK_REF=main
ADD --keep-git-dir=false https://github.com/johannes-z/drawback.git#${DRAWBACK_REF} drawback/
RUN cd drawback \
    && bun install --frozen-lockfile \
    && bun run build \
    && for pkg in core canvas fonts react ui; do (cd "packages/$pkg" && bun link); done

# fumble: install against the linked drawback, then build the client and compile it with the server.
COPY . fumble/
ARG TARGETARCH
RUN cd fumble \
    && bun install --frozen-lockfile \
    && case "$TARGETARCH" in \
         arm64) target=bun-linux-arm64 ;; \
         *) target=bun-linux-x64 ;; \
       esac \
    && bun run build:binary "$target" \
    && mv "dist/bin/fumblevtt-${target#bun-}" /fumblevtt \
    && mkdir /data

# glibc and CA certificates (sign-in providers, module downloads) are all the executable needs.
FROM gcr.io/distroless/cc-debian12:nonroot
COPY --from=build /fumblevtt /app/fumblevtt
COPY --from=build --chown=nonroot:nonroot /data /data
ENV NODE_ENV=production \
    PORT=30000 \
    STORAGE_ROOT=/data
WORKDIR /data
VOLUME /data
EXPOSE 30000
ENTRYPOINT ["/app/fumblevtt"]
