# Scalability recommendations

- Test the real trusted-proxy path with representative classroom egress IPs. The 30-attempt limit was the first observed availability constraint for shared-IP login.
- Profile bcrypt queue time with the existing hash cost before selecting API worker counts. Confirm each worker's CPU headroom with a separate load generator.
- Compare populated-data query plans for study-plan and progress endpoints. Those routes contributed to the tail under concurrent activity. The local fixture gives no evidence for adding Redis or changing indexes blindly.
- Measure tutor queue time separately from real model time to first token and completion. Size inference queues or batching after establishing real GPU behavior.
- Establish a remote video startup, rebuffering, and throughput baseline before deciding on CDN delivery. Local browser playback passed, and loopback video cannot establish WAN capacity.

Keep the current database pooling and deployment architecture until an instrumented staging run identifies a resource ceiling that supports a specific change.
