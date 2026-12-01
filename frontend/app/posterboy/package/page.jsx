import ProtectedRoute from "@/components/ProtectedRoute";
import DashboardLayout from "@/layouts/DashboardLayout";
import PosterBoyPackage from "@/views/posterboy/PosterBoyPackage";
export const dynamic = "force-dynamic";

export default function PosterBoyPackagePage() {
  return (
    <ProtectedRoute allowedRoles={["POSTER_BOY"]}>
      <DashboardLayout>
        <PosterBoyPackage />
      </DashboardLayout>
    </ProtectedRoute>
  );
}
