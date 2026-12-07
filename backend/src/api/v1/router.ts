import { Router } from "express";
import { portalRouter } from "../../modules/portal/portal.routes";
import { router as authRoutes } from "../../modules/auth/auth.routes";
import { router as catalogRoutes } from "../../modules/catalog/catalog.routes";
import { router as readerRoutes } from "../../modules/readers/readers.routes";
import { router as circulationRoutes } from "../../modules/circulation/circulation.routes";
import { router as adminRoutes } from "../../modules/admin/admin.routes";
import { operationalRouter } from "../../modules/operations/operations.routes";
import { portalFeaturesRouter } from "../../modules/portal/portal-features.routes";

export const apiRouter = Router();
apiRouter.use(portalRouter);
apiRouter.use(authRoutes);
apiRouter.use(catalogRoutes);
apiRouter.use(readerRoutes);
apiRouter.use(circulationRoutes);
apiRouter.use(adminRoutes);
apiRouter.use(operationalRouter);
apiRouter.use(portalFeaturesRouter);
