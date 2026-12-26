import { Button } from "~/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import { FieldError } from "~/components/ui/field";
import { TextField } from "./text-field";
import { useActionFetcher } from "./use-action-fetcher";

type OptionsFormProps = { optionNames: string[]; locked: boolean };

export function OptionsForm({ optionNames, locked }: OptionsFormProps) {
  const { Form, pending, formError, fieldErrors } = useActionFetcher();
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Options</h2>
        </CardTitle>
        <CardDescription>
          {locked
            ? "Options can only change while the product has no variants."
            : "For a product with several versions, such as sizes or colors. Leave empty if there is only one version."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {locked ? (
          <p className="text-sm wrap-anywhere">{optionNames.join(", ")}</p>
        ) : (
          <Form
            method="post"
            className="flex max-w-md flex-col items-start gap-4"
          >
            <input type="hidden" name="intent" value="set-options" />
            <TextField
              label="Option names"
              name="optionNames"
              defaultValue={optionNames.join(", ")}
              placeholder="Size, Color"
              description="Separate names with commas, in the order shoppers see them."
              errors={fieldErrors.optionNames}
            />
            <FieldError>{formError}</FieldError>
            <Button
              type="submit"
              variant="outline"
              disabled={pending}
              className="max-md:h-11"
            >
              Save options
            </Button>
          </Form>
        )}
      </CardContent>
    </Card>
  );
}
