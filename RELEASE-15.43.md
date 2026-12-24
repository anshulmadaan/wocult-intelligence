# Wocult Intelligence v15.43

New News Brief lead images use a 1600 x 900 (16:9) JPEG crop. Unsplash processing requests images up to 2400 pixels wide. Computer uploads must be at least 1600 x 900 pixels. The existing JPEG quality steps and strict limit below 100 KB still apply.

The Worker records the new dimensions for newly uploaded lead images. Existing stories remain unchanged. No migration or rules deployment is required.

To roll back, restore the v15.42 dashboard and Worker together.
